/**
 * Health Check Routes
 * Provides endpoints for monitoring server health and status
 */

const express = require('express');
const router = express.Router();
const {
  getQuickHealth,
  getDetailedHealth,
  getHealthMetrics
} = require('../utils/healthCheck');

/**
 * @route   GET /api/health
 * @desc    Quick health check - returns basic status
 * @access  Public
 */
router.get('/', (req, res) => {
  try {
    const health = getQuickHealth();
    const statusCode = health.status === 'healthy' ? 200 : 503;
    res.status(statusCode).json(health);
  } catch (error) {
    res.status(500).json({
      status: 'error',
      message: 'Health check failed',
      timestamp: new Date().toISOString()
    });
  }
});

/**
 * @route   GET /api/health/detailed
 * @desc    Detailed health check - returns comprehensive status
 * @access  Public (consider protecting in production)
 */
router.get('/detailed', (req, res) => {
  try {
    const health = getDetailedHealth();
    const statusCode = health.status === 'healthy' ? 200 : 503;
    res.status(statusCode).json(health);
  } catch (error) {
    res.status(500).json({
      status: 'error',
      message: 'Detailed health check failed',
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

/**
 * @route   GET /api/health/live
 * @desc    Liveness probe - is the server running?
 * @access  Public
 */
router.get('/live', (req, res) => {
  res.status(200).json({
    status: 'alive',
    timestamp: new Date().toISOString()
  });
});

/**
 * @route   GET /api/health/ready
 * @desc    Readiness probe - is the server ready to accept requests?
 * @access  Public
 */
router.get('/ready', (req, res) => {
  try {
    const health = getQuickHealth();
    if (health.status === 'healthy') {
      res.status(200).json({
        status: 'ready',
        timestamp: new Date().toISOString()
      });
    } else {
      res.status(503).json({
        status: 'not_ready',
        reason: 'Server health degraded',
        timestamp: new Date().toISOString()
      });
    }
  } catch (error) {
    res.status(503).json({
      status: 'not_ready',
      reason: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

/**
 * @route   GET /api/health/metrics
 * @desc    Prometheus-style metrics for monitoring
 * @access  Public (consider protecting in production)
 */
router.get('/metrics', (req, res) => {
  try {
    const metrics = getHealthMetrics();
    
    // Return as plain text for Prometheus compatibility
    if (req.headers.accept === 'text/plain') {
      let output = '# BLACKONN Server Metrics\n';
      output += `# Generated at ${new Date().toISOString()}\n\n`;
      
      for (const [key, value] of Object.entries(metrics)) {
        if (typeof value === 'number') {
          output += `blackonn_${key} ${value}\n`;
        }
      }
      
      res.set('Content-Type', 'text/plain');
      return res.send(output);
    }
    
    // Default JSON response
    res.json(metrics);
  } catch (error) {
    res.status(500).json({
      status: 'error',
      message: 'Failed to collect metrics',
      timestamp: new Date().toISOString()
    });
  }
});

/**
 * @route   GET /api/health/ping
 * @desc    Simple ping endpoint for load balancers
 * @access  Public
 */
router.get('/ping', (req, res) => {
  res.send('pong');
});

module.exports = router;
