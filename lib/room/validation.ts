import { z } from 'zod';
export const createRoomSchema = z.object({});
export const roomIdSchema = z.string().uuid();
