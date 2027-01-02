import React from 'react';
import { ExternalLink } from 'lucide-react';

// Deliberately don't transfer the user's prompt, bearer token or current ERP screen.
export function FreefallLink() {
  return (
    <a className="cy-drive-ask cy-pc-entry" target="_blank" rel="noopener noreferrer"
      referrerPolicy="no-referrer" href="http://127.0.0.2:3000/reports/ai-workspace">
      <ExternalLink size={18} aria-hidden="true" />
      Freefall × Gemini <small>가상 업무 체험 · 새 탭</small>
    </a>
  );
}
