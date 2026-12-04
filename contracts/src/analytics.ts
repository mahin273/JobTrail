import { z } from "zod";
import { UuidSchema } from "./common.js";

export const AnalyticsSummaryResponseSchema = z.object({
  range: z.object({
    from: z.string(),
    to: z.string(),
  }),
  applied: z.number().int(),
  active: z.number().int(),
  responses: z.number().int(),
  interviews: z.number().int(),
  offers: z.number().int(),
  response_rate: z.number().nullable(),
  interview_rate: z.number().nullable(),
  offer_rate: z.number().nullable(),
  median_days_to_first_response: z.number().nullable(),
});

export type AnalyticsSummary = z.infer<typeof AnalyticsSummaryResponseSchema>;

export const FunnelStageSchema = z.object({
  stage: z.enum([
    "applied",
    "screening",
    "assessment",
    "interviewing",
    "offer",
    "accepted",
  ]),
  reached: z.number().int(),
});

export const AnalyticsFunnelResponseSchema = z.object({
  items: z.array(FunnelStageSchema),
});

export const TimeseriesBucketSchema = z.object({
  bucket: z.string(),
  applied: z.number().int(),
  responses: z.number().int(),
});

export const AnalyticsTimeseriesResponseSchema = z.object({
  items: z.array(TimeseriesBucketSchema),
});

export const SourceMetricSchema = z.object({
  source: z.string(),
  applied: z.number().int(),
  responses: z.number().int(),
  interviews: z.number().int(),
  response_rate: z.number().nullable(),
  interview_rate: z.number().nullable(),
});

export const AnalyticsSourcesResponseSchema = z.object({
  items: z.array(SourceMetricSchema),
});

export const ResumeMetricSchema = z.object({
  resume_document_id: UuidSchema.nullable(),
  label: z.string(),
  applied: z.number().int(),
  responses: z.number().int(),
  interviews: z.number().int(),
  response_rate: z.number().nullable(),
  interview_rate: z.number().nullable(),
});

export const AnalyticsResumesResponseSchema = z.object({
  items: z.array(ResumeMetricSchema),
});
