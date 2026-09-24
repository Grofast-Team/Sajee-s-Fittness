/**
 * What a coach intent handler decides, before the model ever frames it in
 * prose. React renders the numbers from this struct directly; the model's
 * one-sentence reply is framing text layered on top, never the source of
 * truth for a figure the user sees.
 */
export type CoachAnswer =
  | {
      kind: 'single_food';
      name: string;
      grams: number;
      kcal: number;
      proteinG: number;
      fitsRemaining: boolean;
      pairing: string | null;
    }
  | {
      kind: 'allergy_conflict';
      food: string;
      allergen: string;
    }
  | {
      kind: 'diet_conflict';
      food: string;
      /** The user's diet pattern as stored, e.g. 'vegetarian' or 'vegan'. */
      diet: string;
    }
  | {
      kind: 'food_options';
      options: {
        name: string;
        grams: number;
        kcal: number;
        proteinG: number;
        costRupees: number | null;
        matchedOn: 'cheapest' | 'best_fit';
      }[];
      note: string;
    }
  | {
      kind: 'substitution';
      original: string;
      substitute: string;
      ratio: number;
      note: string | null;
    }
  | {
      kind: 'workout';
      name: string;
      minutes: number;
      focus: string;
    }
  | {
      kind: 'recovery';
      headline: string;
      steps: string[];
      ask: string | null;
    }
  | {
      kind: 'unavailable';
      reason: string;
    };
