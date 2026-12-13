const mongoose = require('mongoose');

// An invite carries everything the new Admin will get: their role and their
// department. Registering copies both onto the Admin, so the person
// registering can't choose them.
const inviteSchema = new mongoose.Schema({
    email: { type: String, required: true },
    // sha256 of the token in the emailed link. The raw token is never stored.
    tokenHash: { type: String, required: true, unique: true },
    role: { type: String, enum: ['HEAD_ADMIN', 'ADMIN'], required: true },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true },
    expiresAt: { type: Date, required: true },
    used: { type: Boolean, default: false },
    usedAt: { type: Date },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "Admin", required: true }
},
    { timestamps: true }
);

const Invite = mongoose.model("Invite", inviteSchema);
module.exports = { Invite };
