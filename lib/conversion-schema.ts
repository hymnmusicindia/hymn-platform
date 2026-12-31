import { z } from 'zod';
import { conversionServices,conversionStages } from './conversion-domain';
export const conversionEventSchema=z.object({id:z.string().uuid(),session:z.string().uuid(),service:z.enum(conversionServices),stage:z.enum(conversionStages),device:z.enum(['mobile','tablet','desktop']),reason:z.enum(['network','validation','provider','verification','unknown']).optional()}).strict();
