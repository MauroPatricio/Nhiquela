import React from 'react';
import { View } from 'react-native';

function formatDateValue(date, mode) {
  const safe = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  if (mode === 'time') {
    const hh = String(safe.getHours()).padStart(2, '0');
    const mm = String(safe.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }
  return safe.toISOString().slice(0, 10);
}

export default function DateTimePicker({ value, mode = 'date', minimumDate, maximumDate, onChange }) {
  const inputType = mode === 'time' ? 'time' : 'date';
  const current = formatDateValue(value, mode);

  const handleChange = (e) => {
    const raw = e?.target?.value;
    if (!raw || typeof onChange !== 'function') return;

    const base = value instanceof Date && !Number.isNaN(value.getTime()) ? new Date(value) : new Date();
    if (mode === 'time') {
      const [h, m] = raw.split(':').map(Number);
      if (!Number.isNaN(h) && !Number.isNaN(m)) {
        base.setHours(h, m, 0, 0);
      }
      onChange({ type: 'set' }, base);
      return;
    }

    const parsed = new Date(`${raw}T12:00:00`);
    if (!Number.isNaN(parsed.getTime())) {
      onChange({ type: 'set' }, parsed);
    }
  };

  return (
    <View style={{ paddingVertical: 6 }}>
      <input
        type={inputType}
        value={current}
        min={minimumDate instanceof Date ? formatDateValue(minimumDate, mode) : undefined}
        max={maximumDate instanceof Date ? formatDateValue(maximumDate, mode) : undefined}
        onChange={handleChange}
        style={{
          padding: '10px 12px',
          borderRadius: 10,
          border: '1px solid #cbd5e1',
          fontSize: 15,
          backgroundColor: '#ffffff',
          color: '#0f172a',
          width: '100%',
        }}
      />
    </View>
  );
}
