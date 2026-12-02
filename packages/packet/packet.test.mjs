import test from 'node:test';
import assert from 'node:assert/strict';
import { buildChecklist } from './checklist.mjs';
import { buildDeadlineICS } from './ics.mjs';

test('buildChecklist extracts verify items with source and clause', () => {
  const res = buildChecklist({
    scheme_id: 'in.example.merit-scholarship',
    version: '0.2.0',
    outcome: 'eligible',
    as_of: '2026-06-01',
    verify: [
      { id: 'enrolment-certificate', text_key: 'v.enrolment_certificate', source_id: 'notif', clause: '5(a)' },
    ],
  });
  assert.equal(res.items.length, 1);
  assert.match(res.markdown, /Clause 5\(a\)/);
});

test('buildDeadlineICS generates valid RFC 5545 calendar event', () => {
  const ics = buildDeadlineICS({
    uid: 'kenri-123@local',
    summary: 'Scholarship Deadline, Phase 1',
    description: 'Submit packet\nBring certificate',
    dateISO: '2026-10-31',
  });
  assert.match(ics, /BEGIN:VCALENDAR/);
  assert.match(ics, /DTSTART;VALUE=DATE:20261031/);
  assert.match(ics, /SUMMARY:Scholarship Deadline\\, Phase 1/);
  assert.match(ics, /END:VCALENDAR/);
});
