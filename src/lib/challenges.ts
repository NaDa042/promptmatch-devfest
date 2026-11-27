import type { Challenge } from "./types";

// Fun, beginner-friendly photo challenges. Keep IDs stable because rooms reference them.
export const challengeSeed: Challenge[] = [
  { id: "street-dog", title: "The Cool Cat", image_url: `${import.meta.env.BASE_URL}challenges/cool-cat.jpg`, difficulty: "Easy" },
  { id: "coffee-shop", title: "Chef Dog", image_url: `${import.meta.env.BASE_URL}challenges/chef-dog.jpg`, difficulty: "Easy" },
  { id: "mountain-lake", title: "Ice Cream Penguin", image_url: `${import.meta.env.BASE_URL}challenges/ice-cream-penguin.jpg`, difficulty: "Easy" },
  { id: "old-camera", title: "Frog on a Bike", image_url: `${import.meta.env.BASE_URL}challenges/frog-bike.jpg`, difficulty: "Easy" },
  { id: "city-night", title: "Movie Night", image_url: `${import.meta.env.BASE_URL}challenges/movie-night.jpg`, difficulty: "Easy" },
  { id: "red-bicycle", title: "Burger Disaster", image_url: `${import.meta.env.BASE_URL}challenges/burger-panda.jpg`, difficulty: "Easy" },
  { id: "desert", title: "Pizza in Space", image_url: `${import.meta.env.BASE_URL}challenges/pizza-space-cat.jpg`, difficulty: "Easy" },
  { id: "pancakes", title: "Rainy Duck", image_url: `${import.meta.env.BASE_URL}challenges/rainy-duck.jpg`, difficulty: "Easy" },
  { id: "architecture", title: "Hamster Driver", image_url: `${import.meta.env.BASE_URL}challenges/hamster-driver.jpg`, difficulty: "Easy" },
  { id: "flowers", title: "Birthday Chaos", image_url: `${import.meta.env.BASE_URL}challenges/birthday-chaos.jpg`, difficulty: "Easy" },
];
