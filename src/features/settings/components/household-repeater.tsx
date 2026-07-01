import { useState, useEffect } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface HouseholdItem {
  type: string;
  amount: string;
}

interface HouseholdRepeaterProps {
  /** Callback with JSON string of household items */
  onChange: (value: string) => void;
  /** Optional initial JSON string */
  initialData?: string;
}

export function HouseholdRepeater({ onChange, initialData }: HouseholdRepeaterProps) {
  const [items, setItems] = useState<HouseholdItem[]>(() => {
    try {
      return initialData ? JSON.parse(initialData) : [];
    } catch {
      return [];
    }
  });

  // Notify parent whenever items change
  useEffect(() => {
    onChange(JSON.stringify(items));
  }, [items, onChange]);



  const addItem = () => {
    setItems((prev) => [...prev, { type: '', amount: '' }]);
  };

  const updateItem = (index: number, field: keyof HouseholdItem, value: string) => {
    setItems((prev) =>
      prev.map((item, i) => (i === index ? { ...item, [field]: value } : item))
    );
  };

  const removeItem = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  return (
    <div className="space-y-4">
      <Label>Household Assets</Label>
      {items.map((item, index) => (
        <div key={index} className="flex gap-2 items-center">
          <Input
            placeholder="Type (e.g., Car, House)"
            value={item.type}
            onChange={(e) => updateItem(index, 'type', e.target.value)}
          />
          <Input
            placeholder="$0.00"
            value={item.amount}
            onChange={(e) => {
              const sanitized = e.target.value.replace(/[^0-9.-]+/g, '');
              updateItem(index, 'amount', sanitized);
            }}
          />
          <Button type="button" variant="destructive" onClick={() => removeItem(index)}>
            Remove
          </Button>
        </div>
      ))}
      <Button type="button" onClick={addItem}>Add Asset</Button>
    </div>
  );
}
