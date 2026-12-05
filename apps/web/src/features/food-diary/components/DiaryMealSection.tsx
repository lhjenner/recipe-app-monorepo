import { useState } from 'react';
import DiaryMealComposer from './DiaryMealComposer';

interface DiaryMealSectionProps {
  profileId: string;
  profileName: string;
  date: string;
  onSaved: () => void;
}

export default function DiaryMealSection(props: DiaryMealSectionProps) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <button className="btn btn-primary" type="button" onClick={() => setIsOpen(true)}>
        Add Meal
      </button>
      {isOpen && <DiaryMealComposer {...props} onClose={() => setIsOpen(false)} />}
    </>
  );
}
