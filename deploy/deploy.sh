#!/bin/bash

#===============================================================================
# BLACKONN VPS Deployment Script
# For Hostinger VPS: 88.222.245.92
# Domain: blackonn.com
#===============================================================================

set -e  # Exit on any error

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
APP_NAME="blackonn"
APP_DIR="/var/www/blackonn"
GIT_REPO="https://github.com/Arunava9732/Arunava45.git"
DOMAIN="blackonn.com"
VPS_IP="88.222.245.92"
NODE_VERSION="20"

#-------------------------------------------------------------------------------
# Helper Functions
#-------------------------------------------------------------------------------

log_info() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

log_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

log_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

log_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

print_banner() {
    echo ""
    echo "=============================================="
    echo "   BLACKONN VPS Deployment"
    echo "   Domain: $DOMAIN"
    echo "   IP: $VPS_IP"
    echo "=============================================="
    echo ""
}

#-------------------------------------------------------------------------------
# System Update & Dependencies
#-------------------------------------------------------------------------------

install_dependencies() {
    log_info "Updating system packages..."
    apt update && apt upgrade -y

    log_info "Installing required packages..."
    apt install -y curl wget git nginx certbot python3-certbot-nginx ufw

    # Install Node.js 20.x
    if ! command -v node &> /dev/null || [[ $(node -v | cut -d'v' -f2 | cut -d'.' -f1) -lt 20 ]]; then
        log_info "Installing Node.js ${NODE_VERSION}.x..."
        curl -fsSL https://deb.nodesource.com/setup_${NODE_VERSION}.x | bash -
        apt install -y nodejs
    else
        log_success "Node.js $(node -v) already installed"
    fi

    # Install PM2 globally
    if ! command -v pm2 &> /dev/null; then
        log_info "Installing PM2..."
        npm install -g pm2
    else
        log_success "PM2 already installed"
    fi

    log_success "All dependencies installed!"
}

#-------------------------------------------------------------------------------
# Firewall Configuration
#-------------------------------------------------------------------------------

configure_firewall() {
    log_info "Configuring firewall..."
    
    ufw allow 22/tcp    # SSH
    ufw allow 80/tcp    # HTTP
    ufw allow 443/tcp   # HTTPS
    ufw --force enable
    
    log_success "Firewall configured!"
}

#-------------------------------------------------------------------------------
# Application Setup
#-------------------------------------------------------------------------------

setup_application() {
    log_info "Setting up application directory..."
    
    # Create directory if not exists
    mkdir -p $APP_DIR
    
    # Clone or pull repository
    if [ -d "$APP_DIR/.git" ]; then
        log_info "Repository exists, pulling latest changes..."
        cd $APP_DIR
        git fetch origin
        git reset --hard origin/main
    else
        log_info "Cloning repository..."
        rm -rf $APP_DIR/*
        git clone $GIT_REPO $APP_DIR
    fi
    
    cd $APP_DIR
    
    log_success "Application code ready!"
}

#-------------------------------------------------------------------------------
# Environment Configuration
#-------------------------------------------------------------------------------

create_env_file() {
    log_info "Creating production .env file..."
    
    cat > $APP_DIR/.env << 'ENVEOF'
# Environment configuration for BLACKONN - PRODUCTION
NODE_ENV=production
PORT=3000
HOST=0.0.0.0

# OAuth / Social
FACEBOOK_APP_ID=YOUR_FACEBOOK_APP_ID
FACEBOOK_APP_SECRET=YOUR_FACEBOOK_APP_SECRET

GOOGLE_CLIENT_ID=YOUR_GOOGLE_CLIENT_ID
GOOGLE_CLIENT_SECRET=YOUR_GOOGLE_CLIENT_SECRET

# SMTP (GoDaddy)
SMTP_HOST=smtpout.secureserver.net
SMTP_PORT=587
SMTP_USER=hello@blackonn.com
SMTP_PASS=YOUR_SMTP_PASSWORD
EMAIL_FROM=hello@blackonn.com

# Application URLs
FRONTEND_URL=https://blackonn.com,https://www.blackonn.com,http://88.222.245.92

# Secrets
JWT_SECRET=YOUR_JWT_SECRET
COOKIE_SECRET=YOUR_COOKIE_SECRET
SESSION_SECRET=YOUR_SESSION_SECRET

# Admin credentials
ADMIN_EMAIL=hello@blackonn.com
ADMIN_PASSWORD=YOUR_ADMIN_PASSWORD
ADMIN_NAME=Admin User

# Security
ALLOW_LOCALHOST_IN_PRODUCTION=false
ENVEOF

    chmod 600 $APP_DIR/.env
    log_success "Environment file created!"
}

#-------------------------------------------------------------------------------
# Install Node Dependencies
#-------------------------------------------------------------------------------

install_node_dependencies() {
    log_info "Installing Node.js dependencies..."
    
    cd $APP_DIR
    
    # Install root dependencies
    if [ -f "package.json" ]; then
        npm install --production
    fi
    
    # Install backend dependencies
    if [ -f "backend/package.json" ]; then
        cd backend
        npm install --production
        cd ..
    fi
    
    log_success "Node.js dependencies installed!"
}

#-------------------------------------------------------------------------------
# Create Required Directories
#-------------------------------------------------------------------------------

setup_directories() {
    log_info "Setting up required directories..."
    
    cd $APP_DIR
    
    # Create upload directories
    mkdir -p backend/uploads/{products,slides,users,contact,misc}
    mkdir -p backend/logs
    mkdir -p backend/pids
    mkdir -p backend/data
    
    # Set permissions
    chown -R www-data:www-data $APP_DIR
    chmod -R 755 $APP_DIR
    chmod -R 775 backend/uploads
    chmod -R 775 backend/data
    chmod -R 775 backend/logs
    
    log_success "Directories created and permissions set!"
}

#-------------------------------------------------------------------------------
# Nginx Configuration
#-------------------------------------------------------------------------------

configure_nginx() {
    log_info "Configuring Nginx..."
    
    # Create nginx config for HTTP (will be updated after SSL)
    cat > /etc/nginx/sites-available/$APP_NAME << 'NGINXEOF'
# BLACKONN - Nginx Configuration
# HTTP only (for initial setup and SSL certificate)

server {
    listen 80;
    listen [::]:80;
    server_name blackonn.com www.blackonn.com 88.222.245.92;

    # Security headers
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;

    # Serve frontend static files
    root /var/www/blackonn/frontend;
    index index.html;

    # Frontend routes - try file, then directory, then index.html
    location / {
        try_files $uri $uri/ /index.html;
    }

    # API proxy to Node.js backend
    location /api/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
        proxy_read_timeout 300s;
        proxy_connect_timeout 75s;

        # CORS headers
        add_header 'Access-Control-Allow-Origin' '$http_origin' always;
        add_header 'Access-Control-Allow-Credentials' 'true' always;
        add_header 'Access-Control-Allow-Methods' 'GET, POST, PUT, DELETE, PATCH, OPTIONS' always;
        add_header 'Access-Control-Allow-Headers' 'Accept,Authorization,Cache-Control,Content-Type,DNT,If-Modified-Since,Keep-Alive,Origin,User-Agent,X-Requested-With' always;

        # Handle preflight
        if ($request_method = 'OPTIONS') {
            add_header 'Access-Control-Allow-Origin' '$http_origin' always;
            add_header 'Access-Control-Allow-Credentials' 'true' always;
            add_header 'Access-Control-Allow-Methods' 'GET, POST, PUT, DELETE, PATCH, OPTIONS' always;
            add_header 'Access-Control-Allow-Headers' 'Accept,Authorization,Cache-Control,Content-Type,DNT,If-Modified-Since,Keep-Alive,Origin,User-Agent,X-Requested-With' always;
            add_header 'Access-Control-Max-Age' 1728000;
            add_header 'Content-Type' 'text/plain charset=UTF-8';
            add_header 'Content-Length' 0;
            return 204;
        }
    }

    # Serve uploaded files
    location /uploads/ {
        alias /var/www/blackonn/backend/uploads/;
        expires 30d;
        add_header Cache-Control "public, immutable";
    }

    # Static assets caching
    location ~* \.(css|js|png|jpg|jpeg|gif|ico|svg|woff|woff2|ttf|eot|webp|mp4|webm)$ {
        expires 30d;
        add_header Cache-Control "public, immutable";
    }

    # Gzip compression
    gzip on;
    gzip_vary on;
    gzip_min_length 1024;
    gzip_proxied any;
    gzip_types text/plain text/css text/xml text/javascript application/javascript application/json application/xml+rss;
    gzip_comp_level 6;

    # Client body size (for file uploads)
    client_max_body_size 100M;

    # Error pages
    error_page 404 /index.html;
    error_page 500 502 503 504 /50x.html;
    location = /50x.html {
        root /usr/share/nginx/html;
    }
}
NGINXEOF

    # Remove default site and enable our site
    rm -f /etc/nginx/sites-enabled/default
    ln -sf /etc/nginx/sites-available/$APP_NAME /etc/nginx/sites-enabled/
    
    # Test nginx config
    nginx -t
    
    # Reload nginx
    systemctl reload nginx
    
    log_success "Nginx configured!"
}

#-------------------------------------------------------------------------------
# SSL Certificate
#-------------------------------------------------------------------------------

setup_ssl() {
    log_info "Setting up SSL certificate with Let's Encrypt..."
    
    # Run certbot
    certbot --nginx -d $DOMAIN -d www.$DOMAIN --non-interactive --agree-tos --email hello@$DOMAIN --redirect
    
    # Enable auto-renewal
    systemctl enable certbot.timer
    systemctl start certbot.timer
    
    log_success "SSL certificate installed!"
}

#-------------------------------------------------------------------------------
# PM2 Process Manager
#-------------------------------------------------------------------------------

setup_pm2() {
    log_info "Setting up PM2 process manager..."
    
    cd $APP_DIR
    
    # Stop existing process if running
    pm2 delete $APP_NAME 2>/dev/null || true
    
    # Start application with PM2
    pm2 start ecosystem.config.js --env production
    
    # Save PM2 process list
    pm2 save
    
    # Setup PM2 to start on boot
    pm2 startup systemd -u root --hp /root
    
    log_success "PM2 configured and application started!"
}

#-------------------------------------------------------------------------------
# Health Check
#-------------------------------------------------------------------------------

health_check() {
    log_info "Performing health check..."
    
    sleep 3
    
    # Check if app is running
    if pm2 status $APP_NAME | grep -q "online"; then
        log_success "Application is running!"
    else
        log_error "Application failed to start. Check logs: pm2 logs $APP_NAME"
        exit 1
    fi
    
    # Check if nginx is running
    if systemctl is-active --quiet nginx; then
        log_success "Nginx is running!"
    else
        log_error "Nginx is not running!"
        exit 1
    fi
    
    # Check API health endpoint
    if curl -s http://localhost:3000/api/health | grep -q "ok"; then
        log_success "API health check passed!"
    else
        log_warning "API health check failed - app may still be starting"
    fi
}

#-------------------------------------------------------------------------------
# Main Deployment Flow
#-------------------------------------------------------------------------------

full_deploy() {
    print_banner
    
    log_info "Starting full deployment..."
    
    install_dependencies
    configure_firewall
    setup_application
    create_env_file
    install_node_dependencies
    setup_directories
    configure_nginx
    setup_pm2
    health_check
    
    echo ""
    echo "=============================================="
    log_success "DEPLOYMENT COMPLETE!"
    echo "=============================================="
    echo ""
    echo "Your site is now available at:"
    echo "  - http://$VPS_IP"
    echo "  - http://$DOMAIN (after DNS propagation)"
    echo ""
    echo "To enable HTTPS, run:"
    echo "  ./deploy.sh ssl"
    echo ""
    echo "Useful commands:"
    echo "  pm2 status          - Check app status"
    echo "  pm2 logs $APP_NAME  - View app logs"
    echo "  pm2 restart $APP_NAME - Restart app"
    echo ""
}

#-------------------------------------------------------------------------------
# Update Only (Quick Deploy)
#-------------------------------------------------------------------------------

quick_update() {
    print_banner
    
    log_info "Performing quick update..."
    
    cd $APP_DIR
    git fetch origin
    git reset --hard origin/main
    
    install_node_dependencies
    
    pm2 restart $APP_NAME
    
    health_check
    
    log_success "Quick update complete!"
}

#-------------------------------------------------------------------------------
# Command Line Arguments
#-------------------------------------------------------------------------------

case "$1" in
    full)
        full_deploy
        ;;
    update)
        quick_update
        ;;
    ssl)
        setup_ssl
        ;;
    nginx)
        configure_nginx
        ;;
    restart)
        pm2 restart $APP_NAME
        log_success "Application restarted!"
        ;;
    logs)
        pm2 logs $APP_NAME
        ;;
    status)
        pm2 status
        ;;
    *)
        echo "Usage: $0 {full|update|ssl|nginx|restart|logs|status}"
        echo ""
        echo "Commands:"
        echo "  full    - Full deployment (first time setup)"
        echo "  update  - Quick update (pull & restart)"
        echo "  ssl     - Setup SSL certificate"
        echo "  nginx   - Reconfigure nginx"
        echo "  restart - Restart application"
        echo "  logs    - View application logs"
        echo "  status  - Check PM2 status"
        exit 1
        ;;
esac

exit 0
