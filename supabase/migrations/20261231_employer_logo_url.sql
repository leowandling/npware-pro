-- ============================================================================
-- Migration: Add logo_url column to employers table
-- Allows storing an employer/company logo image URL or base64 data URL
-- for use on the Employer Report, Tech Cover Sheet, and Employer profile.
-- ============================================================================

ALTER TABLE public.employers
  ADD COLUMN IF NOT EXISTS logo_url text;
