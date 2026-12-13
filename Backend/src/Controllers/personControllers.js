// Thin HTTP layer over personService. A Person is someone named on a thesis;
// ?role=AUTHOR or ?role=SUPERVISOR lists Persons holding that role on a thesis.
const { personService } = require('../modules/catalogue');
const { sendError } = require('./sendError');

const PERSON_FIELDS = ['name', 'email', 'departmentId', 'rollNumber', 'yearOfEnrollment'];
const pick = (body) => Object.fromEntries(PERSON_FIELDS.filter((f) => body[f] !== undefined).map((f) => [f, body[f]]));

const createPerson = async (req, res) => {
  try {
    const person = await personService.create(pick(req.body));
    res.status(201).json({ message: 'Person created', person });
  } catch (error) {
    sendError(res, 'createPerson')(error);
  }
};

const getAllPeople = async (req, res) => {
  try {
    const { items, total, page, limit } = await personService.list(req.query);
    res.status(200).json({ count: items.length, total, page, limit, totalPages: Math.ceil(total / limit), people: items });
  } catch (error) {
    sendError(res, 'getAllPeople')(error);
  }
};

const getPersonById = async (req, res) => {
  try {
    res.status(200).json({ person: await personService.getById(req.params.id) });
  } catch (error) {
    sendError(res, 'getPersonById')(error);
  }
};

const updatePerson = async (req, res) => {
  try {
    const person = await personService.update(req.params.id, pick(req.body));
    res.status(200).json({ message: 'Person updated', person });
  } catch (error) {
    sendError(res, 'updatePerson')(error);
  }
};

const deletePerson = async (req, res) => {
  try {
    await personService.remove(req.params.id);
    res.status(200).json({ message: 'Person deleted' });
  } catch (error) {
    sendError(res, 'deletePerson')(error);
  }
};

module.exports = { createPerson, getAllPeople, getPersonById, updatePerson, deletePerson };
