import { createUserSchema, idParamSchema, updateUserSchema, userListQuerySchema } from '@pkh/shared';
import { Router } from 'express';
import { requirePermission } from '../../middleware/auth.ts';
import { createUser, listUsers, resetPassword, updateUser } from './service.ts';

export const userRoutes = Router()
  .use(requirePermission('users.manage'))
  .get('/', async (req, res) => {
    res.json(await listUsers(userListQuerySchema.parse(req.query)));
  })
  .post('/', async (req, res) => {
    res.status(201).json({ data: await createUser(req, createUserSchema.parse(req.body)) });
  })
  .patch('/:id', async (req, res) => {
    const { id } = idParamSchema.parse(req.params);
    res.json({ data: await updateUser(req, id, updateUserSchema.parse(req.body)) });
  })
  .post('/:id/reset-password', async (req, res) => {
    res.json({ data: await resetPassword(req, idParamSchema.parse(req.params).id) });
  });
