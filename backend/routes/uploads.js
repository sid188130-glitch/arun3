/**
 * File Upload Routes with Security
 * Handles file uploads for products, slides, and other media
 */

const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const { authenticate, isAdmin } = require('../middleware/auth');
const { uploadLimiter, validators } = require('../middleware/security');
const multer = require('multer');

// Upload directories
const UPLOAD_DIRS = {
  products: path.join(__dirname, '..', 'uploads', 'products'),
  slides: path.join(__dirname, '..', 'uploads', 'slides'),
  users: path.join(__dirname, '..', 'uploads', 'users'),
  misc: path.join(__dirname, '..', 'uploads', 'misc'),
  contact: path.join(__dirname, '..', 'uploads', 'contact')
};

// Ensure upload directories exist
Object.values(UPLOAD_DIRS).forEach(dir => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
});

// Allowed file types - security whitelist
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
const ALLOWED_VIDEO_TYPES = ['video/mp4', 'video/webm'];
const MAX_FILE_SIZE = process.env.MAX_FILE_SIZE ? parseInt(process.env.MAX_FILE_SIZE) : 100 * 1024 * 1024; // 100MB
const MAX_VIDEO_SIZE = process.env.MAX_FILE_SIZE ? parseInt(process.env.MAX_FILE_SIZE) : 100 * 1024 * 1024; // 100MB for videos

// Multer helper for streaming multipart uploads
function multerFor(type, fieldName, maxCount = 1, allowedTypesOverride, maxSize) {
  const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOAD_DIRS[type]),
    filename: (req, file, cb) => {
      const prefix = (req.body && req.body.productId) ? `${req.body.productId}_` : '';
      const filename = generateFilename(file.originalname || 'file', prefix);
      cb(null, filename);
    }
  });

  const upload = multer({
    storage,
    limits: { fileSize: maxSize || MAX_FILE_SIZE },
    fileFilter: (req, file, cb) => {
      const allowed = allowedTypesOverride || (file.mimetype && file.mimetype.startsWith('video') ? ALLOWED_VIDEO_TYPES : ALLOWED_IMAGE_TYPES);
      if (allowed.includes(file.mimetype)) cb(null, true);
      else cb(null, false);
    }
  });

  return maxCount === 1 ? upload.single(fieldName) : upload.array(fieldName, maxCount);
}

// Helper function to generate unique filename
function generateFilename(originalName, prefix = '') {
  // Sanitize original name
  const safeName = originalName.replace(/[^a-zA-Z0-9.-]/g, '_');
  const ext = path.extname(safeName).toLowerCase();
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(2, 8);
  return `${prefix}${timestamp}_${random}${ext}`;
}

// Validate file type from base64
function validateFileType(base64Data, allowedTypes) {
  const matches = base64Data.match(/^data:([A-Za-z-+\/]+);base64,/);
  if (matches && matches.length > 1) {
    return allowedTypes.includes(matches[1]);
  }
  return false;
}

// Helper function to save base64 file
async function saveBase64File(base64Data, directory, filename) {
  // Remove data URL prefix if present
  const matches = base64Data.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
  
  let buffer;
  if (matches && matches.length === 3) {
    buffer = Buffer.from(matches[2], 'base64');
  } else {
    buffer = Buffer.from(base64Data, 'base64');
  }
  
  const filepath = path.join(directory, filename);
  await fs.promises.writeFile(filepath, buffer);
  
  return filepath;
}

// Upload single product image (base64) - with rate limiting
router.post('/product-image', uploadLimiter, authenticate, isAdmin, multerFor('products', 'image', 1), async (req, res) => {
  try {
    // If multipart upload used, multer will populate req.file
    if (req.file) {
      const filename = path.basename(req.file.path);
      return res.json({ success: true, url: `/uploads/products/${filename}`, filename });
    }

    const { image, productId, type = 'main' } = req.body;
    
    if (!image) {
      return res.status(400).json({ success: false, error: 'No image provided' });
    }
    
    // Validate file type
    if (!validateFileType(image, ALLOWED_IMAGE_TYPES)) {
      return res.status(400).json({ success: false, error: 'Invalid image type. Allowed: JPEG, PNG, GIF, WebP' });
    }
    
    // Check file size
    const base64Data = image.replace(/^data:([A-Za-z-+\/]+);base64,/, '');
    const fileSize = Buffer.from(base64Data, 'base64').length;
    if (fileSize > MAX_FILE_SIZE) {
      return res.status(400).json({ success: false, error: 'File too large. Maximum size: 100MB' });
    }
    
    const prefix = type === 'main' ? 'main_' : 'thumb_';
    const filename = generateFilename('image.jpg', `${productId || 'prod'}_${prefix}`);
    
    await saveBase64File(image, UPLOAD_DIRS.products, filename);
    
    const fileUrl = `/uploads/products/${filename}`;
    
    res.json({ 
      success: true, 
      url: fileUrl,
      filename: filename
    });
  } catch (error) {
    console.error('Upload product image error:', error);
    res.status(500).json({ success: false, error: 'Failed to upload image' });
  }
});

// Upload multiple product thumbnails (base64) - with rate limiting
router.post('/product-thumbnails', uploadLimiter, authenticate, isAdmin, multerFor('products', 'images', 10), async (req, res) => {
  try {
    // If multipart used
    if (req.files && req.files.length > 0) {
      const urls = req.files.map(f => ({ filename: path.basename(f.path), url: `/uploads/products/${path.basename(f.path)}` }));
      return res.json({ success: true, urls: urls.map(u => u.url) });
    }

    const { images, productId } = req.body;
    
    if (!images || !Array.isArray(images) || images.length === 0) {
      return res.status(400).json({ success: false, error: 'No images provided' });
    }
    
    // Limit number of thumbnails
    if (images.length > 10) {
      return res.status(400).json({ success: false, error: 'Maximum 10 thumbnails allowed' });
    }
    
    const urls = [];
    
    for (let index = 0; index < images.length; index++) {
      const image = images[index];
      
      // Validate each image
      if (!validateFileType(image, ALLOWED_IMAGE_TYPES)) {
        return res.status(400).json({ success: false, error: `Invalid image type for thumbnail ${index + 1}` });
      }
      
      const filename = generateFilename('thumb.jpg', `${productId || 'prod'}_thumb${index}_`);
      await saveBase64File(image, UPLOAD_DIRS.products, filename);
      urls.push(`/uploads/products/${filename}`);
    }
    
    res.json({ 
      success: true, 
      urls: urls
    });
  } catch (error) {
    console.error('Upload thumbnails error:', error);
    res.status(500).json({ success: false, error: 'Failed to upload thumbnails' });
  }
});

// Upload slide media (base64) - with rate limiting
router.post('/slide-media', uploadLimiter, authenticate, isAdmin, multerFor('slides', 'media', 1), async (req, res) => {
  try {
    // If multipart used
    if (req.file) {
      const filename = path.basename(req.file.path);
      return res.json({ success: true, url: `/api/uploads/slides/${filename}`, filename });
    }

    const { media, type = 'image', slideId } = req.body;
    
    if (!media) {
      return res.status(400).json({ success: false, error: 'No media provided' });
    }
    
    // Validate media type using helper function
    const allowedTypes = type === 'video' ? ALLOWED_VIDEO_TYPES : ALLOWED_IMAGE_TYPES;
    if (!validateFileType(media, allowedTypes)) {
      return res.status(400).json({ success: false, error: `Invalid ${type} type` });
    }
    
    // Check file size
    const base64Data = media.replace(/^data:([A-Za-z-+\/]+);base64,/, '');
    const fileSize = Buffer.from(base64Data, 'base64').length;
    const maxSize = type === 'video' ? MAX_VIDEO_SIZE : MAX_FILE_SIZE;
    if (fileSize > maxSize) {
      return res.status(400).json({ success: false, error: `File too large. Maximum size: 100MB` });
    }
    
    const ext = type === 'video' ? '.mp4' : '.jpg';
    const filename = generateFilename(`slide${ext}`, `${slideId || 'slide'}_`);
    
    await saveBase64File(media, UPLOAD_DIRS.slides, filename);
    
    const fileUrl = `/api/uploads/slides/${filename}`;
    
    res.json({ 
      success: true, 
      url: fileUrl,
      filename: filename
    });
  } catch (error) {
    console.error('Upload slide media error:', error);
    res.status(500).json({ success: false, error: 'Failed to upload media' });
  }
});

// Upload user avatar (base64) - with rate limiting
router.post('/user-avatar', uploadLimiter, authenticate, multerFor('users', 'avatar', 1, ALLOWED_IMAGE_TYPES, 5 * 1024 * 1024), async (req, res) => {
  try {
    // If multipart used
    if (req.file) {
      const filename = path.basename(req.file.path);
      return res.json({ success: true, url: `/uploads/users/${filename}`, filename });
    }

    const { image } = req.body;
    
    if (!image) {
      return res.status(400).json({ success: false, error: 'No image provided' });
    }
    
    // Validate it's an image
    if (!validateFileType(image, ALLOWED_IMAGE_TYPES)) {
      return res.status(400).json({ success: false, error: 'Invalid image type. Allowed: JPEG, PNG, GIF, WebP' });
    }
    
    // Check file size (5MB max for avatars)
    const base64Data = image.replace(/^data:([A-Za-z-+\/]+);base64,/, '');
    const fileSize = Buffer.from(base64Data, 'base64').length;
    if (fileSize > 5 * 1024 * 1024) {
      return res.status(400).json({ success: false, error: 'Avatar too large. Maximum size: 5MB' });
    }
    
    const filename = generateFilename('avatar.jpg', `user_${req.user.id}_`);
    await saveBase64File(image, UPLOAD_DIRS.users, filename);
    
    const fileUrl = `/uploads/users/${filename}`;
    
    res.json({ 
      success: true, 
      url: fileUrl,
      filename: filename
    });
  } catch (error) {
    console.error('Upload avatar error:', error);
    res.status(500).json({ success: false, error: 'Failed to upload avatar' });
  }
});

// Upload misc file (base64) - with rate limiting
router.post('/misc', uploadLimiter, authenticate, isAdmin, multerFor('misc', 'file', 1), async (req, res) => {
  try {
    // If multipart used
    if (req.file) {
      const filename = path.basename(req.file.path);
      return res.json({ success: true, url: `/uploads/misc/${filename}`, filename });
    }

    const { file, filename: originalName } = req.body;
    
    if (!file) {
      return res.status(400).json({ success: false, error: 'No file provided' });
    }
    
    // Validate file type (only allow images and videos for misc)
    if (!validateFileType(file, [...ALLOWED_IMAGE_TYPES, ...ALLOWED_VIDEO_TYPES])) {
      return res.status(400).json({ success: false, error: 'Invalid file type' });
    }
    
    // Check file size
    const base64Data = file.replace(/^data:([A-Za-z-+\/]+);base64,/, '');
    const fileSize = Buffer.from(base64Data, 'base64').length;
    if (fileSize > MAX_FILE_SIZE) {
      return res.status(400).json({ success: false, error: 'File too large. Maximum size: 100MB' });
    }
    
    const filename = generateFilename(originalName || 'file', 'misc_');
    await saveBase64File(file, UPLOAD_DIRS.misc, filename);
    
    const fileUrl = `/uploads/misc/${filename}`;
    
    res.json({ 
      success: true, 
      url: fileUrl,
      filename: filename
    });
  } catch (error) {
    console.error('Upload misc file error:', error);
    res.status(500).json({ success: false, error: 'Failed to upload file' });
  }
});

// Serve uploaded files
router.get('/products/:filename', async (req, res) => {
  try {
    const filepath = path.join(UPLOAD_DIRS.products, req.params.filename);
    await fs.promises.access(filepath, fs.constants.R_OK);
    return res.sendFile(filepath);
  } catch (err) {
    return res.status(404).json({ success: false, error: 'File not found' });
  }
});

router.get('/slides/:filename', async (req, res) => {
  try {
    const filepath = path.join(UPLOAD_DIRS.slides, req.params.filename);
    await fs.promises.access(filepath, fs.constants.R_OK);
    return res.sendFile(filepath);
  } catch (err) {
    return res.status(404).json({ success: false, error: 'File not found' });
  }
});

router.get('/users/:filename', async (req, res) => {
  try {
    const filepath = path.join(UPLOAD_DIRS.users, req.params.filename);
    await fs.promises.access(filepath, fs.constants.R_OK);
    return res.sendFile(filepath);
  } catch (err) {
    return res.status(404).json({ success: false, error: 'File not found' });
  }
});

router.get('/misc/:filename', async (req, res) => {
  try {
    const filepath = path.join(UPLOAD_DIRS.misc, req.params.filename);
    await fs.promises.access(filepath, fs.constants.R_OK);
    return res.sendFile(filepath);
  } catch (err) {
    return res.status(404).json({ success: false, error: 'File not found' });
  }
});

// Delete uploaded file (admin only)
router.delete('/:type/:filename', authenticate, isAdmin, async (req, res) => {
  try {
    const { type, filename } = req.params;

    if (!UPLOAD_DIRS[type]) {
      return res.status(400).json({ success: false, error: 'Invalid upload type' });
    }

    const filepath = path.join(UPLOAD_DIRS[type], filename);

    try {
      await fs.promises.access(filepath, fs.constants.F_OK);
      await fs.promises.unlink(filepath);
      return res.json({ success: true, message: 'File deleted successfully' });
    } catch (err) {
      return res.status(404).json({ success: false, error: 'File not found' });
    }
  } catch (error) {
    console.error('Delete file error:', error);
    res.status(500).json({ success: false, error: 'Failed to delete file' });
  }
});

// List uploaded files (admin only)
router.get('/list/:type', authenticate, isAdmin, async (req, res) => {
  try {
    const { type } = req.params;

    if (!UPLOAD_DIRS[type]) {
      return res.status(400).json({ success: false, error: 'Invalid upload type' });
    }

    const dir = UPLOAD_DIRS[type];
    const filenames = await fs.promises.readdir(dir);
    const fileInfos = await Promise.all(filenames.map(async (filename) => {
      const filepath = path.join(dir, filename);
      try {
        const stats = await fs.promises.stat(filepath);
        return {
          filename,
          url: `/uploads/${type}/${filename}`,
          size: stats.size,
          createdAt: stats.birthtime
        };
      } catch (e) {
        return null;
      }
    }));

    const files = fileInfos.filter(Boolean);
    res.json({ success: true, files });
  } catch (error) {
    console.error('List files error:', error);
    res.status(500).json({ success: false, error: 'Failed to list files' });
  }
});

// Get storage stats (admin only)
router.get('/stats', authenticate, isAdmin, async (req, res) => {
  try {
    const stats = {};
    let totalSize = 0;
    let totalFiles = 0;

    for (const [type, dir] of Object.entries(UPLOAD_DIRS)) {
      try {
        const files = await fs.promises.readdir(dir);
        let typeSize = 0;

        await Promise.all(files.map(async (filename) => {
          try {
            const filepath = path.join(dir, filename);
            const fileStats = await fs.promises.stat(filepath);
            typeSize += fileStats.size;
          } catch (e) {
            // ignore missing files
          }
        }));

        stats[type] = {
          count: files.length,
          size: typeSize,
          sizeFormatted: formatBytes(typeSize)
        };

        totalSize += typeSize;
        totalFiles += files.length;
      } catch (e) {
        stats[type] = { count: 0, size: 0, sizeFormatted: formatBytes(0) };
      }
    }

    res.json({
      success: true,
      stats,
      total: {
        files: totalFiles,
        size: totalSize,
        sizeFormatted: formatBytes(totalSize)
      }
    });
  } catch (error) {
    console.error('Get stats error:', error);
    res.status(500).json({ success: false, error: 'Failed to get stats' });
  }
});

// Upload contact attachments (public - up to 3 images, max 5MB each)
router.post('/contact-attachments', uploadLimiter, multerFor('contact', 'images', 3, ALLOWED_IMAGE_TYPES, 5 * 1024 * 1024), async (req, res) => {
  try {
    // If multipart upload used
    if (req.files && req.files.length > 0) {
      const urls = req.files.map(f => ({
        filename: path.basename(f.path),
        url: `/api/uploads/contact/${path.basename(f.path)}`
      }));
      return res.json({ success: true, attachments: urls });
    }

    // Handle base64 uploads
    const { images } = req.body;
    
    if (!images || !Array.isArray(images) || images.length === 0) {
      return res.status(400).json({ success: false, error: 'No images provided' });
    }

    if (images.length > 3) {
      return res.status(400).json({ success: false, error: 'Maximum 3 images allowed' });
    }

    const attachments = [];
    const maxSize = 5 * 1024 * 1024; // 5MB

    for (const image of images) {
      // Validate file type
      if (!validateFileType(image, ALLOWED_IMAGE_TYPES)) {
        return res.status(400).json({ success: false, error: 'Invalid image type. Allowed: JPEG, PNG, GIF, WebP' });
      }

      // Check file size
      const base64Data = image.replace(/^data:([A-Za-z-+\/]+);base64,/, '');
      const fileSize = Buffer.from(base64Data, 'base64').length;
      if (fileSize > maxSize) {
        return res.status(400).json({ success: false, error: 'Each image must be less than 5MB' });
      }

      const filename = generateFilename('attachment.jpg', 'contact_');
      await saveBase64File(image, UPLOAD_DIRS.contact, filename);
      
      attachments.push({
        filename,
        url: `/api/uploads/contact/${filename}`
      });
    }

    res.json({ success: true, attachments });
  } catch (error) {
    console.error('Upload contact attachments error:', error);
    res.status(500).json({ success: false, error: 'Failed to upload attachments' });
  }
});

// Serve contact attachments
router.get('/contact/:filename', async (req, res) => {
  try {
    const { filename } = req.params;
    const safeName = path.basename(filename);
    const filepath = path.join(UPLOAD_DIRS.contact, safeName);
    
    if (!fs.existsSync(filepath)) {
      return res.status(404).json({ success: false, error: 'File not found' });
    }
    
    res.sendFile(filepath);
  } catch (error) {
    console.error('Serve contact file error:', error);
    res.status(500).json({ success: false, error: 'Failed to serve file' });
  }
});

// Helper function to format bytes
function formatBytes(bytes) {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

module.exports = router;
