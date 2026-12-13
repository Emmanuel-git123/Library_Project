// Express 5 passes a rejected promise from an async handler to the central
// error handler (src/http/errors.js), so these need no try/catch. The body was
// already checked by the department schema in src/http/schemas.js.
const mongoose = require('mongoose');
const { Department } = require('../../models/Department');

const notFound = (res) => res.status(404).json({ message: 'Department not found' });
const conflict = (error) => {
    if (error.code === 11000) return Object.assign(new Error('A department with this name already exists'), { status: 409 });
    return error;
};

const createDepartment = async (req, res) => {
    const department = await Department.create({ name: req.body.name }).catch((e) => Promise.reject(conflict(e)));
    res.status(201).json({ message: 'Department created', department });
};

const getAllDepartments = async (req, res) => {
    const departments = await Department.find().sort({ name: 1 }).lean();
    res.status(200).json({ count: departments.length, departments });
};

const getDepartmentById = async (req, res) => {
    const department = mongoose.isValidObjectId(req.params.id) ? await Department.findById(req.params.id).lean() : null;
    if (!department) return notFound(res);
    res.status(200).json({ department });
};

const updateDepartment = async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return notFound(res);
    const department = await Department.findByIdAndUpdate(
        req.params.id,
        { $set: { name: req.body.name } },
        { new: true, runValidators: true },
    ).lean().catch((e) => Promise.reject(conflict(e)));
    if (!department) return notFound(res);
    res.status(200).json({ message: 'Department updated', department });
};

const deleteDepartment = async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return notFound(res);
    const department = await Department.findByIdAndDelete(req.params.id);
    if (!department) return notFound(res);
    res.status(200).json({ message: 'Department deleted' });
};

module.exports = { createDepartment, getAllDepartments, getDepartmentById, updateDepartment, deleteDepartment };
