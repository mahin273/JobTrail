export const APPLICATION_SOURCES = [
  { value: "linkedin", label: "LinkedIn" },
  { value: "company_site", label: "Company site" },
  { value: "referral", label: "Referral" },
  { value: "indeed", label: "Indeed" },
  { value: "bdjobs", label: "BDJobs" },
  { value: "glassdoor", label: "Glassdoor" },
  { value: "email", label: "Email" },
  { value: "other", label: "Other" },
] as const;

export const EMPLOYMENT_TYPES = [
  { value: "full_time", label: "Full-time" },
  { value: "part_time", label: "Part-time" },
  { value: "contract", label: "Contract" },
  { value: "internship", label: "Internship" },
  { value: "other", label: "Other" },
] as const;
