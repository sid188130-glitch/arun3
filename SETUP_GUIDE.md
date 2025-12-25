# 🚀 BLACKONN Production Deployment Guide

Complete step-by-step guide to deploy BLACKONN on Hostinger VPS.

---

## 📋 Server Details

| Item | Value |
|------|-------|
| VPS IP | `88.222.245.92` |
| Port | `3000` |
| Domain | `blackonn.com` |
| Git Repository | `https://github.com/Arunava9732/Arunava45.git` |
| Admin Email | `hello@blackonn.com` |

---

## 🔐 Pre-Deployment Checklist

Before starting, ensure you have:

- [ ] SSH access to your VPS (`ssh root@88.222.245.92`)
- [ ] Domain DNS pointing to VPS IP (A records)
- [ ] Git repository is up to date

### DNS Configuration (Do This First!)

Go to your domain registrar and add these DNS records:

| Type | Name | Value | TTL |
|------|------|-------|-----|
| A | @ | 88.222.245.92 | 3600 |
| A | www | 88.222.245.92 | 3600 |

⏰ Wait 5-30 minutes for DNS propagation before setting up SSL.

---

## 📦 Step 1: Connect to VPS

```bash
# Connect via SSH
ssh root@88.222.245.92

# Enter your VPS password when prompted
```

---

## 📦 Step 2: Initial System Setup

```bash
# Update system packages
apt update && apt upgrade -y

# Install required packages
apt install -y curl wget git nginx certbot python3-certbot-nginx ufw

# Install Node.js 20.x
curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
apt install -y nodejs

# Verify Node.js installation
node -v  # Should show v20.x.x
npm -v   # Should show 10.x.x

# Install PM2 globally
npm install -g pm2
```

---

## 🔥 Step 3: Configure Firewall

```bash
# Allow SSH, HTTP, and HTTPS
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp

# Enable firewall
ufw --force enable

# Check status
ufw status
```

---

## 📂 Step 4: Clone Repository

```bash
# Create application directory
mkdir -p /var/www/blackonn

# Clone the repository
git clone https://github.com/Arunava9732/Arunava45.git /var/www/blackonn

# Navigate to app directory
cd /var/www/blackonn
```

---

## ⚙️ Step 5: Create Environment File

```bash
# Create .env file with all configuration
cat > /var/www/blackonn/.env << 'EOF'
# BLACKONN Production Environment
NODE_ENV=production
PORT=3000
HOST=0.0.0.0

# OAuth / Social Login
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

# Application URLs (CORS allowed origins)
FRONTEND_URL=https://blackonn.com,https://www.blackonn.com,http://88.222.245.92

# Security Secrets
JWT_SECRET=YOUR_JWT_SECRET
COOKIE_SECRET=YOUR_COOKIE_SECRET
SESSION_SECRET=YOUR_SESSION_SECRET

# Admin Account
ADMIN_EMAIL=hello@blackonn.com
ADMIN_PASSWORD=YOUR_ADMIN_PASSWORD
ADMIN_NAME=Admin User

# Security
ALLOW_LOCALHOST_IN_PRODUCTION=false
EOF

# Secure the .env file
chmod 600 /var/www/blackonn/.env
```

---

## 📦 Step 6: Install Dependencies

```bash
cd /var/www/blackonn

# Install root dependencies (if any)
npm install --production 2>/dev/null || true

# Install backend dependencies
cd backend
npm install --production

# Return to app root
cd ..
```

---

## 📁 Step 7: Create Required Directories

```bash
# Create directories for uploads and logs
mkdir -p backend/uploads/{products,slides,users,contact,misc}
mkdir -p backend/logs
mkdir -p backend/pids
mkdir -p backend/data

# Set ownership to www-data (nginx user)
chown -R www-data:www-data /var/www/blackonn

# Set directory permissions
chmod -R 755 /var/www/blackonn
chmod -R 775 backend/uploads
chmod -R 775 backend/data
chmod -R 775 backend/logs
```

---

## 🌐 Step 8: Configure Nginx

```bash
# Create nginx configuration
cat > /etc/nginx/sites-available/blackonn << 'EOF'
# BLACKONN Nginx Configuration

server {
    listen 80;
    listen [::]:80;
    server_name blackonn.com www.blackonn.com 88.222.245.92;

    # Security headers
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;

    # Frontend static files
    root /var/www/blackonn/frontend;
    index index.html;

    # Frontend routes
    location / {
        try_files $uri $uri/ /index.html;
    }

    # API proxy to Node.js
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
    gzip_types text/plain text/css text/xml text/javascript application/javascript application/json;
    gzip_comp_level 6;

    # Max upload size
    client_max_body_size 100M;

    # Error pages
    error_page 404 /index.html;
}
EOF

# Remove default nginx site
rm -f /etc/nginx/sites-enabled/default

# Enable our site
ln -sf /etc/nginx/sites-available/blackonn /etc/nginx/sites-enabled/

# Test nginx configuration
nginx -t

# Reload nginx
systemctl reload nginx
```

---

## 🚀 Step 9: Start Application with PM2

```bash
cd /var/www/blackonn

# Start application
pm2 start ecosystem.config.js --env production

# Save PM2 process list
pm2 save

# Setup PM2 to start on system boot
pm2 startup systemd -u root --hp /root

# Check status
pm2 status
```

---

## ✅ Step 10: Verify Deployment

```bash
# Check if app is running
pm2 status

# Check app logs
pm2 logs blackonn --lines 20

# Test API health endpoint
curl http://localhost:3000/api/health

# Test via browser
# Open: http://88.222.245.92
```

---

## 🔒 Step 11: Setup SSL Certificate (After DNS Propagation)

⚠️ **Wait until DNS has propagated before running this!**

Check DNS propagation: https://www.whatsmydns.net/#A/blackonn.com

```bash
# Get SSL certificate from Let's Encrypt
certbot --nginx -d blackonn.com -d www.blackonn.com --non-interactive --agree-tos --email hello@blackonn.com --redirect

# Enable auto-renewal
systemctl enable certbot.timer
systemctl start certbot.timer

# Test renewal
certbot renew --dry-run
```

---

## 🔑 Step 12: Configure OAuth (Google & Facebook)

### Google OAuth Setup

1. Go to: https://console.cloud.google.com/apis/credentials
2. Select your OAuth 2.0 Client ID
3. Add to **Authorized JavaScript origins**:
   - `https://blackonn.com`
   - `https://www.blackonn.com`
4. Add to **Authorized redirect URIs**:
   - `https://blackonn.com/api/auth/google/callback`
   - `https://www.blackonn.com/api/auth/google/callback`
5. Click **Save**

### Facebook OAuth Setup

1. Go to: https://developers.facebook.com/apps/871349981923156/settings/basic/
2. Add **App Domains**: `blackonn.com`
3. Go to **Facebook Login > Settings**
4. Add to **Valid OAuth Redirect URIs**:
   - `https://blackonn.com/`
   - `https://www.blackonn.com/`
5. Click **Save Changes**

---

## 📱 Useful Commands

### Application Management

```bash
# Check app status
pm2 status

# View logs (live)
pm2 logs blackonn

# View last 100 log lines
pm2 logs blackonn --lines 100

# Restart application
pm2 restart blackonn

# Stop application
pm2 stop blackonn

# Delete application from PM2
pm2 delete blackonn
```

### Quick Update (Pull & Restart)

```bash
cd /var/www/blackonn
git pull origin main
cd backend && npm install --production && cd ..
pm2 restart blackonn
```

### Nginx Commands

```bash
# Test configuration
nginx -t

# Reload nginx
systemctl reload nginx

# Restart nginx
systemctl restart nginx

# View nginx logs
tail -f /var/log/nginx/error.log
```

### System Commands

```bash
# Check disk space
df -h

# Check memory usage
free -m

# Check running processes
htop
```

---

## 🔄 Automated Deployment Script

For future deployments, use the deploy script:

```bash
# Make script executable (first time only)
chmod +x /var/www/blackonn/deploy/deploy.sh

# Full deployment
/var/www/blackonn/deploy/deploy.sh full

# Quick update (pull & restart)
/var/www/blackonn/deploy/deploy.sh update

# Setup SSL
/var/www/blackonn/deploy/deploy.sh ssl

# Restart app
/var/www/blackonn/deploy/deploy.sh restart

# View logs
/var/www/blackonn/deploy/deploy.sh logs
```

---

## 🐛 Troubleshooting

### App Not Starting

```bash
# Check PM2 logs for errors
pm2 logs blackonn --lines 50

# Check if port 3000 is in use
lsof -i :3000

# Manually run app to see errors
cd /var/www/blackonn/backend
node server.js
```

### Nginx Errors

```bash
# Check nginx error log
tail -50 /var/log/nginx/error.log

# Check nginx access log
tail -50 /var/log/nginx/access.log

# Test configuration
nginx -t
```

### SSL Certificate Issues

```bash
# Check certificate status
certbot certificates

# Force renewal
certbot renew --force-renewal

# Check SSL configuration
curl -vI https://blackonn.com 2>&1 | grep -i "ssl\|certificate"
```

### Permission Issues

```bash
# Fix ownership
chown -R www-data:www-data /var/www/blackonn

# Fix permissions
chmod -R 755 /var/www/blackonn
chmod -R 775 /var/www/blackonn/backend/uploads
chmod -R 775 /var/www/blackonn/backend/data
```

---

## 📊 Final Checklist

After deployment, verify everything works:

- [ ] Site loads at `http://88.222.245.92`
- [ ] Site loads at `https://blackonn.com` (after SSL)
- [ ] Admin login works at `/admin.html`
- [ ] Products page loads
- [ ] Cart functionality works
- [ ] Google OAuth login works
- [ ] Facebook OAuth login works
- [ ] Contact form sends emails
- [ ] File uploads work
- [ ] SSL certificate is valid

---

## 📞 Support

If you encounter any issues:

1. Check PM2 logs: `pm2 logs blackonn`
2. Check nginx logs: `tail -f /var/log/nginx/error.log`
3. Verify .env file: `cat /var/www/blackonn/.env`
4. Test API directly: `curl http://localhost:3000/api/health`

---

**🎉 Congratulations! Your BLACKONN e-commerce site is now live!**
