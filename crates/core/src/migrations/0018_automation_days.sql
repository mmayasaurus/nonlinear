-- Keep the calendar day when the Mac moves to a different time zone.
ALTER TABLE automations ADD COLUMN next_day TEXT;
