import { toAppLanguage } from '../config/languages';
import type { ReminderService } from '../services/reminder.service';
import { asyncHandler } from '../utils/asyncHandler';
import { currentUser, paramId } from './helpers';

const lang = (query: unknown) => toAppLanguage(typeof query === 'string' ? query : undefined);

export const createReminderController = (reminders: ReminderService) => ({
  mine: asyncHandler(async (req, res) => { res.json({ data: await reminders.mine(currentUser(req), lang(req.query.lang)) }); }),
  dismiss: asyncHandler(async (req, res) => { res.json({ data: await reminders.dismiss(currentUser(req), paramId(req)) }); }),
  book: asyncHandler(async (req, res) => { res.status(201).json({ data: await reminders.book(currentUser(req), paramId(req), req.body) }); }),
  overview: asyncHandler(async (req, res) => { res.json({ data: await reminders.overview(lang(req.query.lang)) }); }),
  run: asyncHandler(async (req, res) => {
    // One customer: wait and return what happened. Everyone: run in the background; the page asks for progress.
    if (req.body?.customerEmail) { res.json({ data: await reminders.run({ customerEmail: req.body.customerEmail }) }); return; }
    res.status(202).json({ data: reminders.start() });
  }),
});
