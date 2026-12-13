// Side effects of access events. In Week 1 they run inline from emit();
// in Week 2 a worker runs the same functions from the outbox, so they must be
// safe to run twice (sending the same invite email twice is harmless).
const { config } = require('../../../config/env');
const { domainEvents } = require('../events');
const { mailer } = require('./mailer');

const ROLE_NAMES = { HEAD_ADMIN: 'Head Admin', ADMIN: 'Admin' };

async function sendInviteEmail({ email, role, token }) {
  const link = new URL('/register', config.frontendUrl);
  link.searchParams.set('inviteToken', token);
  await mailer.send({
    to: email,
    subject: `You are invited as ${ROLE_NAMES[role]} on ethesis@nitt`,
    html: `<p>You have been invited as a ${ROLE_NAMES[role]}. Click the link below to complete your registration:</p>
<p><a href="${link.href}">Accept invite</a></p>
<p>This link expires in 24 hours.</p>`,
  });
}

let registered = false;
function registerEmailHandlers() {
  if (registered) return;
  registered = true;
  domainEvents.on('InviteSent', sendInviteEmail);
}

module.exports = { registerEmailHandlers, sendInviteEmail };
