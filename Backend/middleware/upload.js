const multer = require('multer');

// PDFs are kept in memory (no temp files) and handed to the storage module.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 30 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype !== 'application/pdf') {
      // status 400 tells the central error handler this is the caller's mistake.
      return cb(Object.assign(new Error('Only PDF files are allowed'), { status: 400 }));
    }
    return cb(null, true);
  },
});

module.exports = upload;
