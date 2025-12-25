/**
 * PM2 Ecosystem Configuration (cleaned)
 * Single, production-ready configuration for PM2
 */
module.exports = {
  apps: [
    {
      name: 'blackonn',
      script: 'backend/server.js',
      cwd: __dirname,
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      autorestart: true,
      max_memory_restart: '500M',
      env: {
        NODE_ENV: 'development',
        PORT: 3000
      },
      // Load variables from the project .env when starting with PM2
      // PM2 will inject these into the process environment for the app
      env_file: './.env',
      env_production: {
        NODE_ENV: 'production',
        PORT: process.env.PORT || 3000
      },
      // Logging (placed under backend/ for easier permissions)
      out_file: './backend/logs/out.log',
      error_file: './backend/logs/error.log',
      pid_file: './backend/pids/blackonn.pid',
      merge_logs: true,
      log_date_format: 'YYYY-MM-DD HH:mm Z'
    }
  ]
};
