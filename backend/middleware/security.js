/**
 * Security Middleware for BLACKONN E-Commerce
 * Implements comprehensive security measures
 */

const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const hpp = require('hpp');
const crypto = require('crypto');
const { validationResult } = require('express-validator');

// ============ SECURITY HEADERS (Helmet) ============
const isProduction = process.env.NODE_ENV === 'production';

// Build CSP directives with stricter settings in production
const styleSrc = ["'self'", "https://fonts.googleapis.com", "https://cdn.jsdelivr.net", "https://cdnjs.cloudflare.com", "https://accounts.google.com"];
const scriptSrc = ["'self'", "https://accounts.google.com", "https://apis.google.com", "https://connect.facebook.net", "https://www.facebook.com", "https://cdn.jsdelivr.net", "https://cdnjs.cloudflare.com"];

if (!isProduction) {
  // Allow easier development (inline scripts/styles) in non-production only
  styleSrc.unshift("'unsafe-inline'");
  scriptSrc.unshift("'unsafe-inline'", "'unsafe-eval'");
}

const securityHeaders = helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc,
      fontSrc: ["'self'", "data:", "https://fonts.gstatic.com", "https://cdn.jsdelivr.net", "https://cdnjs.cloudflare.com"],
      imgSrc: ["'self'", "data:", "blob:", "https:", "http:"],
      scriptSrc,
      frameSrc: ["'self'", "https://accounts.google.com", "https://www.facebook.com"],
      connectSrc: ["'self'", "https://accounts.google.com", "https://graph.facebook.com", "https://www.facebook.com"],
      objectSrc: ["'none'"],
      upgradeInsecureRequests: isProduction ? [] : null
    }
  },
  crossOriginEmbedderPolicy: false,
  crossOriginResourcePolicy: { policy: "cross-origin" }
});

// ============ RATE LIMITING ============

// General API rate limiter
const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 500, // 500 requests per 15 minutes
  message: {
    success: false,
    error: 'Too many requests. Please try again later.',
    retryAfter: '15 minutes'
  },
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => {
    // Skip rate limiting for static files
    return req.path.match(/\.(js|css|png|jpg|jpeg|gif|ico|svg|woff|woff2|ttf)$/);
  }
});

// Strict rate limiter for authentication routes
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10, // 10 attempts per 15 minutes
  message: {
    success: false,
    error: 'Too many login attempts. Please try again in 15 minutes.',
    retryAfter: '15 minutes'
  },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true // Don't count successful logins
});

// Rate limiter for password reset
const passwordResetLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 5, // 5 attempts per hour
  message: {
    success: false,
    error: 'Too many password reset attempts. Please try again in 1 hour.',
    retryAfter: '1 hour'
  },
  standardHeaders: true,
  legacyHeaders: false
});

// Rate limiter for registration
const registrationLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 5, // 5 registrations per hour per IP
  message: {
    success: false,
    error: 'Too many registration attempts. Please try again in 1 hour.',
    retryAfter: '1 hour'
  },
  standardHeaders: true,
  legacyHeaders: false
});

// Rate limiter for contact form
const contactLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 10, // 10 messages per hour
  message: {
    success: false,
    error: 'Too many messages sent. Please try again later.',
    retryAfter: '1 hour'
  },
  standardHeaders: true,
  legacyHeaders: false
});

// Rate limiter for file uploads
const uploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 50, // 50 uploads per hour
  message: {
    success: false,
    error: 'Upload limit reached. Please try again later.',
    retryAfter: '1 hour'
  },
  standardHeaders: true,
  legacyHeaders: false
});

// ============ INPUT SANITIZATION ============

// Sanitize user input to prevent XSS
const sanitizeInput = (obj) => {
  if (typeof obj === 'string') {
    // Remove HTML tags and dangerous characters
    return obj
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
      .replace(/<[^>]*>/g, '')
      .replace(/javascript:/gi, '')
      .replace(/on\w+\s*=/gi, '')
      .trim();
  }
  if (Array.isArray(obj)) {
    return obj.map(sanitizeInput);
  }
  if (obj && typeof obj === 'object') {
    const sanitized = {};
    for (const key in obj) {
      if (Object.prototype.hasOwnProperty.call(obj, key)) {
        sanitized[key] = sanitizeInput(obj[key]);
      }
    }
    return sanitized;
  }
  return obj;
};

const sanitizationMiddleware = (req, res, next) => {
  if (req.body) {
    req.body = sanitizeInput(req.body);
  }
  if (req.query) {
    req.query = sanitizeInput(req.query);
  }
  if (req.params) {
    req.params = sanitizeInput(req.params);
  }
  next();
};

// ============ VALIDATION HELPERS ============

const validators = {
  // Email validation
  isValidEmail: (email) => {
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    return emailRegex.test(email) && email.length <= 255;
  },

  // Password validation (min 8 chars, at least 1 letter and 1 number)
  isValidPassword: (password) => {
    return password && 
           password.length >= 8 && 
           password.length <= 128 &&
           /[a-zA-Z]/.test(password) && 
           /\d/.test(password);
  },

  // Phone validation
  isValidPhone: (phone) => {
    const cleaned = phone.replace(/[\s\-\(\)\+]/g, '');
    return /^\d{10,15}$/.test(cleaned);
  },

  // Name validation
  isValidName: (name) => {
    return name && 
           name.trim().length >= 2 && 
           name.trim().length <= 100 &&
           /^[a-zA-Z\s\-'\.]+$/.test(name.trim());
  },

  // Check for SQL/NoSQL injection patterns
  hasDangerousPatterns: (str) => {
    if (typeof str !== 'string') return false;
    const patterns = [
      /(\$where|\$gt|\$lt|\$ne|\$eq|\$regex)/i, // MongoDB operators
      /(union\s+select|select\s+\*|drop\s+table|insert\s+into|delete\s+from)/i, // SQL
      /(<script|javascript:|on\w+\s*=)/i // XSS
    ];
    return patterns.some(pattern => pattern.test(str));
  },

  // Validate file upload
  isValidFileType: (mimetype, allowedTypes) => {
    return allowedTypes.includes(mimetype);
  },

  // Validate file size (in bytes)
  isValidFileSize: (size, maxSize) => {
    return size <= maxSize;
  }
};

// Validation middleware factory
const validateRequest = (validations) => {
  // Support two styles:
  // 1) An array of express-validator chains: validateRequest([ body('name')... ])
  // 2) An object-based simple schema used by the original implementation
  if (Array.isArray(validations)) {
    return async (req, res, next) => {
      try {
        // Run each express-validator middleware sequentially
        for (const validator of validations) {
          await new Promise((resolve, reject) => {
            validator(req, res, (err) => {
              if (err) return reject(err);
              resolve();
            });
          });
        }

        const errors = validationResult(req);
        if (!errors.isEmpty()) {
          const errArray = errors.array().map(e => e.msg || `${e.param} ${e.msg}`);
          return res.status(400).json({ success: false, error: errArray[0], errors: errArray });
        }

        return next();
      } catch (err) {
        return next(err);
      }
    };
  }

  // Object-based (legacy) validation
  return (req, res, next) => {
    const errors = [];

    for (const [field, rules] of Object.entries(validations)) {
      const value = req.body[field];

      if (rules.required && (!value || (typeof value === 'string' && !value.trim()))) {
        errors.push(`${field} is required`);
        continue;
      }

      if (value) {
        if (rules.email && !validators.isValidEmail(value)) {
          errors.push('Invalid email format');
        }
        if (rules.password && !validators.isValidPassword(value)) {
          errors.push('Password must be at least 8 characters with letters and numbers');
        }
        if (rules.phone && !validators.isValidPhone(value)) {
          errors.push('Invalid phone number');
        }
        if (rules.name && !validators.isValidName(value)) {
          errors.push('Invalid name format');
        }
        if (rules.maxLength && value.length > rules.maxLength) {
          errors.push(`${field} must be less than ${rules.maxLength} characters`);
        }
        if (rules.minLength && value.length < rules.minLength) {
          errors.push(`${field} must be at least ${rules.minLength} characters`);
        }
        if (validators.hasDangerousPatterns(value)) {
          errors.push('Invalid characters detected');
        }
      }
    }

    if (errors.length > 0) {
      return res.status(400).json({
        success: false,
        error: errors[0],
        errors: errors
      });
    }

    next();
  };
};

// ============ SECURITY LOGGING ============

const securityLogger = (req, res, next) => {
  const start = Date.now();
  
  res.on('finish', () => {
    const duration = Date.now() - start;
    const logData = {
      timestamp: new Date().toISOString(),
      method: req.method,
      path: req.path,
      status: res.statusCode,
      duration: `${duration}ms`,
      ip: req.ip || req.connection.remoteAddress,
      userAgent: req.get('User-Agent')?.substring(0, 100)
    };
    
    // Log suspicious activity
    if (res.statusCode === 401 || res.statusCode === 403 || res.statusCode === 429) {
      console.warn('🔒 Security Event:', JSON.stringify(logData));
    }
  });
  
  next();
};

// ============ PREVENT PARAMETER POLLUTION ============
const parameterPollution = hpp({
  whitelist: ['sort', 'fields', 'page', 'limit', 'category', 'size', 'color']
});

// ============ TRUSTED PROXY SETTINGS ============
const configureTrust = (app) => {
  // Trust first proxy (for rate limiting behind reverse proxy)
  app.set('trust proxy', 1);
};

// ============ EXPORTS ============
module.exports = {
  securityHeaders,
  generalLimiter,
  authLimiter,
  passwordResetLimiter,
  registrationLimiter,
  contactLimiter,
  uploadLimiter,
  sanitizationMiddleware,
  validateRequest,
  validators,
  securityLogger,
  parameterPollution,
  configureTrust
};
