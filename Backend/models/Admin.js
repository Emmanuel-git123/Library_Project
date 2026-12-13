const mongoose = require('mongoose');

const adminSchema = new mongoose.Schema({
    username: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    // LIBRARY_ADMIN: the central library; invites one HEAD_ADMIN per department.
    // HEAD_ADMIN: a department's HoD; invites ADMINs to that department.
    // ADMIN: archives theses for their own department.
    role: { type: String, enum: ['LIBRARY_ADMIN', 'HEAD_ADMIN', 'ADMIN'], default: 'ADMIN' },
    // Every Admin and Head Admin belongs to exactly one department.
    // The Library Admin belongs to none.
    departmentId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Department',
        required: function () { return this.role !== 'LIBRARY_ADMIN'; },
    },
    status: { type: String, enum: ['pending', 'active'], default: 'pending' }
},
    { timestamps: true }
);

const Admin = mongoose.model("Admin", adminSchema);
module.exports = { Admin };
