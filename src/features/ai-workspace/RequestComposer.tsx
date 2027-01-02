import React from 'react';

type Props = {
  value: string;
  onChange: (value: string) => void;
  onSend: (text: string) => void;
  disabled: boolean;
  placeholder: string;
  limit?: number;
  children?: React.ReactNode;
};

export function RequestComposer({value, onChange, onSend, disabled, placeholder, limit = 1200, children}: Props) {
  const send = () => {
    if (!disabled && value.trim()) onSend(value.trim());
  };
  return <form className="cy-request" onSubmit={event => { event.preventDefault(); send(); }}>
    <label htmlFor="ai-workspace-question">업무 요청</label>
    <textarea id="ai-workspace-question" value={value} disabled={disabled} maxLength={limit}
      rows={2} placeholder={placeholder} onChange={event => onChange(event.target.value)}
      onKeyDown={event => {
        if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
          event.preventDefault();
          send();
        }
      }}/>
    <div className="ai-workspace__actions">
      <button className="ai-workspace__primary" disabled={disabled || !value.trim()} type="submit">요청하기</button>
      {children}
    </div>
  </form>;
}
