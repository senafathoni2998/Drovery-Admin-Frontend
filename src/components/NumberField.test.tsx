import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import NumberField from './NumberField';

const HINT = 'Write it like 1000 or 12.50';

describe('NumberField', () => {
  it('asks a phone for the keypad that can type the number', () => {
    render(
      <>
        <NumberField label="Price" value="" decimals={2} />
        <NumberField label="Count" value="" decimals={0} />
        <NumberField label="Latitude" value="" signed />
      </>,
    );
    expect(screen.getByLabelText('Price')).toHaveAttribute('inputmode', 'decimal');
    expect(screen.getByLabelText('Count')).toHaveAttribute('inputmode', 'numeric');
    // Some keypads have no minus, and most of Indonesia is south of the equator.
    expect(screen.getByLabelText('Latitude')).not.toHaveAttribute('inputmode');
  });

  it.each(['abc', '12 km', '1.000', '1,234.50'])('says how to write %j', (typed) => {
    render(<NumberField label="Price" value={typed} decimals={2} helperText="Optional cap" />);
    expect(screen.getByText(HINT)).toBeInTheDocument();
    expect(screen.getByLabelText('Price')).toBeInvalid();
  });

  it.each(['', '-', ',', '12,50'])('leaves its helper text alone for %j', (typed) => {
    render(<NumberField label="Price" value={typed} decimals={2} helperText="Optional cap" />);
    expect(screen.getByText('Optional cap')).toBeInTheDocument();
    expect(screen.getByLabelText('Price')).toBeValid();
  });

  it('asks for digits only in a count', () => {
    render(<NumberField label="Count" value="1.000" decimals={0} />);
    expect(screen.getByText('Digits only, like 1000')).toBeInTheDocument();
  });
});
