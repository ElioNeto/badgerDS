import { useState } from 'react';
import { Input } from '../src';

/** Example consumer: the current count is a description, the settled count is a status. */
export function CountedInput() {
  const [value, setValue] = useState('');
  const [announcement, setAnnouncement] = useState('');
  return (
    <>
      <Input label="Title" value={value} onChanged={setValue} describedBy="title-count"
        onBlur={(event) => setAnnouncement(`${event.currentTarget.value.length} characters`)} />
      <span id="title-count">{value.length} characters</span>
      <span role="status">{announcement}</span>
    </>
  );
}
