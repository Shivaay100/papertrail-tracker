import express from 'express';
import cors from 'cors';
import { PrismaClient } from '@prisma/client';
import { getOrderStatus, nextStage, recommendOrders, STAGE_LABELS, TODAY } from './rules.js';
const prisma = new PrismaClient();
const app = express(); app.use(cors()); app.use(express.json());
const dateOnly = (d: Date | null) => d ? d.toISOString().slice(0, 10) : null;
function view(order: any) {
  return { ...order, receivedOn: dateOnly(order.receivedOn), stageSince: dateOnly(order.stageSince), neededBy: dateOnly(order.neededBy), ...getOrderStatus(order), stageLabel: STAGE_LABELS[order.stage] ?? order.stage, dataWarning: order.stage === 'ON_HOLD' && !order.holdReason ? 'Missing hold reason in imported sample data' : null };
}
function actorAndName(body: any) { const actor = String(body?.actor ?? '').trim(); if (!actor) throw new Error('Please enter the name of the person making this change.'); return actor; }
app.get('/api/health', (_req, res) => res.json({ ok: true, today: TODAY }));
app.get('/api/orders', async (req, res) => {
  const orders = (await prisma.order.findMany({ orderBy: { reference: 'asc' } })).map(view);
  const stage = String(req.query.stage ?? 'ALL'), status = String(req.query.status ?? 'ALL');
  res.json(orders.filter(o => (stage === 'ALL' || o.stage === stage) && (status === 'ALL' || o.status === status)));
});
app.get('/api/orders/:id/history', async (req, res) => {
  const order = await prisma.order.findUnique({ where: { id: Number(req.params.id) } });
  if (!order) return res.status(404).json({ error: 'Order not found.' });
  res.json(await prisma.orderHistory.findMany({ where: { orderId: order.id }, orderBy: { createdAt: 'desc' } }));
});
app.post('/api/orders/:id/advance', async (req, res) => {
  try {
    const actor = actorAndName(req.body); const id = Number(req.params.id); const order = await prisma.order.findUnique({ where: { id } });
    if (!order) return res.status(404).json({ error: 'Order not found.' });
    const to = nextStage(order.stage);
    const updated = await prisma.$transaction(async tx => {
      const saved = await tx.order.update({ where: { id }, data: { stage: to, stageSince: new Date(`${TODAY}T00:00:00.000Z`) } });
      await tx.orderHistory.create({ data: { orderId: id, actor, action: 'STAGE_CHANGED', fromValue: order.stage, toValue: to } }); return saved;
    }); res.json(view(updated));
  } catch (e) { res.status(400).json({ error: (e as Error).message }); }
});
app.post('/api/orders/:id/hold', async (req, res) => {
  try {
    const actor = actorAndName(req.body), reason = String(req.body?.reason ?? '').trim(), id = Number(req.params.id);
    if (!reason) throw new Error('A hold reason is required.');
    const order = await prisma.order.findUnique({ where: { id } }); if (!order) return res.status(404).json({ error: 'Order not found.' });
    if (order.stage === 'DELIVERED') throw new Error('Delivered orders cannot be put on hold.');
    if (order.stage === 'ON_HOLD') throw new Error('This order is already on hold.');
    const saved = await prisma.$transaction(async tx => {
      const result = await tx.order.update({ where: { id }, data: { heldFrom: order.stage, stage: 'ON_HOLD', holdReason: reason, stageSince: new Date(`${TODAY}T00:00:00.000Z`) } });
      await tx.orderHistory.create({ data: { orderId: id, actor, action: 'PUT_ON_HOLD', fromValue: order.stage, toValue: 'ON_HOLD', note: reason } }); return result;
    }); res.json(view(saved));
  } catch (e) { res.status(400).json({ error: (e as Error).message }); }
});
app.post('/api/orders/:id/resume', async (req, res) => {
  try {
    const actor = actorAndName(req.body), id = Number(req.params.id), order = await prisma.order.findUnique({ where: { id } });
    if (!order) return res.status(404).json({ error: 'Order not found.' });
    if (order.stage !== 'ON_HOLD' || !order.heldFrom) throw new Error('Only an order on hold with a saved previous stage can be resumed.');
    const saved = await prisma.$transaction(async tx => {
      const result = await tx.order.update({ where: { id }, data: { stage: order.heldFrom!, heldFrom: null, holdReason: null, stageSince: new Date(`${TODAY}T00:00:00.000Z`) } });
      await tx.orderHistory.create({ data: { orderId: id, actor, action: 'RESUMED', fromValue: 'ON_HOLD', toValue: order.heldFrom, note: order.holdReason } }); return result;
    }); res.json(view(saved));
  } catch (e) { res.status(400).json({ error: (e as Error).message }); }
});
app.get('/api/recommendations', async (_req, res) => {
  const orders = await prisma.order.findMany(); res.json(recommendOrders(orders.map(o => ({ ...o, receivedOn: dateOnly(o.receivedOn)!, neededBy: dateOnly(o.neededBy) }))));
});
app.post('/api/customer/track', async (req, res) => {
  const reference = String(req.body?.reference ?? '').trim().toUpperCase(), email = String(req.body?.email ?? '').trim().toLowerCase();
  if (!reference || !email) return res.status(400).json({ error: 'Enter both your order reference and email address.' });
  const order = await prisma.order.findFirst({ where: { reference, email } });
  if (!order) return res.status(404).json({ error: 'We could not find an order matching those details.' });
  const result = view(order);
  // Do not expose internal hold notes, audit actors, or operations-only priority data.
  res.json({ reference: result.reference, service: result.service, stage: result.stage, stageLabel: result.stageLabel, dueDate: result.dueDate, status: result.status, late: result.late, atRisk: result.atRisk, customerMessage: result.stage === 'ON_HOLD' ? 'Your application needs attention. Our team will contact you with the next steps.' : result.stage === 'DELIVERED' ? 'Your document has been delivered.' : `Your application is currently at the “${result.stageLabel}” stage.` });
});
const port = Number(process.env.PORT ?? 4000); app.listen(port, () => console.log(`PaperTrail API listening on http://localhost:${port} (business date ${TODAY})`));
