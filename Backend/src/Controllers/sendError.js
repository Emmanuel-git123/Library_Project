// Replies with the status a service error carries (400, 404), or 500.
const sendError = (res, where) => (error) => {
  if (error.status) return res.status(error.status).json({ message: error.message });
  console.error(`Error in ${where}:`, error);
  return res.status(500).json({ message: 'Internal Server Error' });
};

module.exports = { sendError };
