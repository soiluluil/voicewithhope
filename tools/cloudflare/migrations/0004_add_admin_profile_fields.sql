-- Add admin permissions and profile image fields

ALTER TABLE admins
ADD COLUMN permissions TEXT NOT NULL DEFAULT '[]';

ALTER TABLE admins
ADD COLUMN profile_image_url TEXT NOT NULL DEFAULT '';