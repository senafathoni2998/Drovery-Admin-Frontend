import { TextField } from '@mui/material';
import type { TextFieldProps } from '@mui/material';

import { parseNumber } from '../utils/parseNumber';

type NumberFieldProps = Omit<TextFieldProps, 'type' | 'value'> & {
  /** The text as typed. Read it with parseNumber(). */
  value: string;
  /** The most digits after the separator: 2 for money, 0 for a count. */
  decimals?: number;
  /** Can be negative. Some phone keypads have no minus, so these get the full keyboard. */
  signed?: boolean;
};

/**
 * A text field for a number. Not type="number": that hands over something other than what was
 * typed, and says nothing. "4,5" comes out as 45 in Chrome in English and as blank in Firefox.
 */
export default function NumberField({
  value,
  decimals,
  signed = false,
  error = false,
  helperText,
  slotProps,
  ...props
}: NumberFieldProps) {
  // Blank, or only a sign or a separator, is a number that is still being typed.
  const started = !/^-?[.,]?$/.test(value.trim());
  const unreadable = started && parseNumber(value, decimals) === null;
  const howTo = decimals === 0 ? 'Digits only, like 1000' : 'Write it like 1000 or 12.50';
  const keypad = decimals === 0 ? 'numeric' : 'decimal';

  return (
    <TextField
      {...props}
      value={value}
      error={error || unreadable}
      helperText={unreadable ? howTo : helperText}
      slotProps={{ ...slotProps, htmlInput: { inputMode: signed ? undefined : keypad } }}
    />
  );
}
