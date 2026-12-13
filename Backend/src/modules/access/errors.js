// A business-rule failure with the HTTP status the API should answer with.
// Services throw it; controllers turn it into a response.
class AccessError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

module.exports = { AccessError };
