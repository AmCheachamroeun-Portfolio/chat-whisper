/**
 * Facts about whoever runs this deployment. The code cannot know them, so every
 * empty one shows on the legal pages as "to be confirmed", and both pages stay
 * marked as drafts and hidden from search engines until all are filled in.
 *
 * Filling these in does not make the wording legally sufficient anywhere: have it
 * checked for the places where you offer the service.
 */
export const OPERATOR: Record<'name' | 'contact' | 'dataRegion' | 'governingLaw' | 'minimumAge' | 'effectiveDate', string | null> = {
  /** The person or organisation responsible for the service. */
  name: null,
  /** Where privacy requests, reports and questions go, e.g. an email address. */
  contact: null,
  /** Where the Firebase databases and Cloudinary account store data. */
  dataRegion: null,
  governingLaw: null,
  /** The youngest age allowed to use the service, e.g. "16". */
  minimumAge: null,
  /** e.g. "1 January 2027". */
  effectiveDate: null,
};

export const operatorConfirmed = Object.values(OPERATOR).every(Boolean);
