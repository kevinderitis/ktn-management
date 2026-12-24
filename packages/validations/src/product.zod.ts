import { z } from 'zod';

export const measurementUnitOptions = ['GRAMS', 'MILLILITERS', 'UNITS'] as const;

export const insertProductSchema = z.object({
  name: z.string().min(1, 'El nombre es obligatorio'),
  code: z.string().min(1, 'El código es obligatorio').regex(/^[A-Z0-9_-]+$/, 'El código debe ser alfanumérico'),
  category: z.string().min(1, 'La categoría es obligatoria'),
  description: z.string().optional(),
  measurementUnit: z.enum(measurementUnitOptions),
  minimumStock: z.number().int().min(0, 'El stock mínimo debe ser mayor a 0'),
});

export const updateProductSchema = insertProductSchema.merge(
  z.object({
    active: z.boolean().optional(),
  })
);

export type InsertProductInput = z.infer<typeof insertProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
