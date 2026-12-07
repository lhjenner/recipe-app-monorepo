interface DiaryMealSectionProps {
  onOpen: () => void;
}

export default function DiaryMealSection({ onOpen }: DiaryMealSectionProps) {
  return (
      <button className="btn btn-primary food-diary-add-desktop" type="button" onClick={onOpen}>
        Add Meal
      </button>
  );
}
