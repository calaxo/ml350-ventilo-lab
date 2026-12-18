// Couleurs de séries fixes par ventilo, dans un ordre stable partout dans l'app.
export const FAN_COLORS = ["#5b9bd5", "#4cb782", "#e0954f", "#9b7fd6"]; // bleu, vert, orange, violet

export function fanColor(index) {
  return FAN_COLORS[index % FAN_COLORS.length];
}
