// Universities with the most research citing AIID data, counted in December 2026 from the research
// sections of the bibliography (https://bib.incidentdatabase.ai/). An author's affiliation comes from
// OpenAlex; a thesis counts for the university that granted it. Works are bibliography entries with at
// least one author at the university; authors are the distinct authors there. Entries without a DOI are
// not yet counted, so these are floors. Sorted by works, then authors.
const institutions = [
  { name: 'Carnegie Mellon University', works: 21, authors: 49, logo: 'cmu.png' },
  { name: 'Stanford University', works: 20, authors: 41, logo: 'stanford.png' },
  { name: 'University of Oxford', works: 18, authors: 46, logo: 'oxford.png' },
  { name: 'Massachusetts Institute of Technology', works: 18, authors: 26, logo: 'mit.png' },
  { name: 'University of Cambridge', works: 18, authors: 22, logo: 'cambridge.png' },
  { name: 'Technical University of Munich', works: 13, authors: 18, logo: 'tum.png' },
  { name: 'Harvard University', works: 13, authors: 17, logo: 'harvard.png' },
  { name: 'Zhejiang University', works: 12, authors: 23, logo: 'zju.png' },
  { name: "King's College London", works: 11, authors: 16, logo: 'kcl.png' },
  { name: 'Cornell University', works: 10, authors: 15, logo: 'cornell.png' },
  { name: 'University of Toronto', works: 9, authors: 17, logo: 'utoronto.png' },
  { name: 'University of California, Berkeley', works: 9, authors: 16, logo: 'berkeley.png' },
  { name: 'University of Illinois Urbana-Champaign', works: 9, authors: 13, logo: 'uiuc.png' },
  { name: 'Johns Hopkins University', works: 8, authors: 9, logo: 'jhu.png' },
  { name: 'Purdue University', works: 8, authors: 8, logo: 'purdue.png' },
  { name: 'Politecnico di Torino', works: 8, authors: 3, logo: 'polito.png' },
  { name: 'The University of Texas at Austin', works: 7, authors: 16, logo: 'ut-austin.png' },
  { name: 'University of Washington', works: 7, authors: 10, logo: 'uw.png' },
  { name: 'University College London', works: 7, authors: 8, logo: 'ucl.png' },
  { name: 'Yale University', works: 6, authors: 29, logo: 'yale.png' },
  { name: 'Northwestern University', works: 6, authors: 13, logo: 'northwestern.png' },
  { name: 'Northeastern University', works: 6, authors: 10, logo: 'northeastern.png' },
  { name: 'KTH Royal Institute of Technology', works: 6, authors: 8, logo: 'kth.png' },
  { name: 'Georgetown University', works: 6, authors: 5, logo: 'georgetown.png' },
  { name: 'Defence Institute of Advanced Technology', works: 6, authors: 1, logo: 'diat.png' },
];

export default institutions;
