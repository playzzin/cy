import React from 'react';

// A single-line input can silently clip its current value on paper.
export const DocumentInput = (props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <>
        <input {...props} className={`print:hidden ${props.className || ''}`} />
        <span className="hidden print:inline" style={{ whiteSpace: 'pre-wrap' }}>{props.value}</span>
    </>
);
