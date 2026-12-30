/** Cover-refreshed heroes share their painted identity in selection and HUD.
 * Original portraits/3D archive remain intact; other actors keep their artwork. */
export function actorPortraitPath(id: string): string {
  return id === 'christian' || id === 'natalie'
    ? `./sprites/portraits/${id}.png` : `./models/portraits/${id}.png`;
}
