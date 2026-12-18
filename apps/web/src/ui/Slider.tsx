import {
  Slider as BareSlider,
  SliderThumb as BareSliderThumb,
  SliderTrack as BareSliderTrack,
} from 'react-aria-components';
import { Slider as ShadcnSlider } from '@/components/ui/slider';

/**
 * React Aria's Slider, track and thumbs without shadcn's look – for a slider drawn over a picture
 * of its own (a video's timeline): thumbs dragged and moved with the keys, each an `<input
 * type="range">` read out; the caller lays them out (`className`).
 */
export { BareSlider, BareSliderThumb, BareSliderTrack };

interface SliderProps {
  /** Its name, read out – a visible text beside it says the same. */
  label: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  disabled?: boolean;
  className?: string;
}

/** UI kit "Slider": shadcn's `slider` (React Aria's Slider), one thumb; each move goes out. */
export function Slider({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  disabled,
  className,
}: SliderProps) {
  return (
    <ShadcnSlider
      aria-label={label}
      value={value}
      onChange={onChange}
      minValue={min}
      maxValue={max}
      step={step}
      isDisabled={disabled}
      className={className}
    />
  );
}
