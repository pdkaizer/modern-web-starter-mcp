// Input schemas shared by tools and the hosted /starter.zip endpoint, so they
// all accept and refuse the same details.

import { z } from 'zod';
import { FONT_CATEGORIES } from './brand.js';
import { LAYOUTS } from './site-setup.js';

// A font the reader wants for headings or body text
export const fontSchema = (role: string) => z.object({
  family: z.string().trim().min(1).max(60).describe('Font family name as Google Fonts or the foundry writes it, e.g. "Source Sans 3".'),
  category: z.enum(FONT_CATEGORIES).optional().describe('Its style, for the fallback font: serif, sans-serif, monospace, display or handwriting.'),
  weights: z.array(z.number().int().min(100).max(900)).max(9).optional().describe(`Weights to load from Google Fonts, only ones the family has. Default: ${role === 'heading' ? '400' : '400, 500, 600 and 700'}.`),
  googleFonts: z.boolean().optional().describe('Load it from Google Fonts (default true). false if the user will add the font files themselves.'),
}).optional().describe(`The ${role} font, if the user has one. Omit to keep the starter's.`);

export const brandColorSchema = z.string().trim().regex(/^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, 'Use a hex colour like #2563eb.')
  .optional().describe("The user's brand colour as hex, e.g. #2563eb. Omit to keep the starter's amber.");
export const secondaryColorSchema = z.string().trim().regex(/^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, 'Use a hex colour like #0f766e.')
  .optional().describe("An optional second brand colour as hex, e.g. #0f766e, for eyebrows, labels, highlights and decoration (--accent-2-*). Links, buttons and focus rings stay on the brand colour. Omit to use the brand colour for both.");

/** A new site's details: create_project (with a folder, logo and icon besides) and get_starter. */
export const siteShape = {
  siteName: z.string().trim().min(1).max(80).describe('The site or app name, exactly as the user gave it. Shown in the nav logo, page titles and footer.'),
  tagline: z.string().trim().max(200).optional().describe('Optional one-line description of the site, from the user. Used on the home page and in its meta description.'),
  navItems: z.array(z.object({
    label: z.string().trim().min(1).max(40).describe('Nav label, e.g. "About".'),
    layout: z.enum(LAYOUTS).optional().describe('Page layout: basic (default), article, landing or sidebar.'),
  })).min(1).max(8).describe('The main navigation items, in order, not including Home.'),
  brandColor: brandColorSchema,
  secondaryColor: secondaryColorSchema,
  headingFont: fontSchema('heading'),
  bodyFont: fontSchema('body'),
};

export const siteSchema = z.object(siteShape);
export type SiteInput = z.infer<typeof siteSchema>;
