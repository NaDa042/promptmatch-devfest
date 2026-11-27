import type { Challenge } from "./types";

// Replace these image URLs with locally stored files in public/challenges when ready.
// Keep the challenge IDs stable because Supabase room records reference them.
export const challengeSeed: Challenge[] = [
  { id: "street-dog", title: "Rainy ride", image_url: "https://images.unsplash.com/photo-1552053831-71594a27632d?w=1400&q=85", difficulty: "Easy" },
  { id: "coffee-shop", title: "Coffee moment", image_url: "https://images.unsplash.com/photo-1445116572660-236099ec97a0?w=1400&q=85", difficulty: "Easy" },
  { id: "mountain-lake", title: "Mountain lake", image_url: "https://images.unsplash.com/photo-1470770841072-f978cf4d019e?w=1400&q=85", difficulty: "Medium" },
  { id: "old-camera", title: "Vintage camera", image_url: "https://images.unsplash.com/photo-1516035069371-29a1b244cc32?w=1400&q=85", difficulty: "Medium" },
  { id: "city-night", title: "City at night", image_url: "https://images.unsplash.com/photo-1519608487953-e999c86e7455?w=1400&q=85", difficulty: "Medium" },
  { id: "red-bicycle", title: "Red bicycle", image_url: "https://images.unsplash.com/photo-1485965120184-e220f721d03e?w=1400&q=85", difficulty: "Easy" },
  { id: "desert", title: "Desert landscape", image_url: "https://images.unsplash.com/photo-1509316785289-025f5b846b35?w=1400&q=85", difficulty: "Medium" },
  { id: "pancakes", title: "Breakfast table", image_url: "https://images.unsplash.com/photo-1528207776546-365bb710ee93?w=1400&q=85", difficulty: "Easy" },
  { id: "architecture", title: "Modern architecture", image_url: "https://images.unsplash.com/photo-1487958449943-2429e8be8625?w=1400&q=85", difficulty: "Hard" },
  { id: "flowers", title: "Flower market", image_url: "https://images.unsplash.com/photo-1490750967868-88aa4486c946?w=1400&q=85", difficulty: "Easy" },
];