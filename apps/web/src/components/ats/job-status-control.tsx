"use client";

import { useState, useTransition } from "react";

import { setJobStatus } from "@/lib/ats/actions";
import { JOB_STATUS_LABELS, type JobStatus } from "@/lib/ats/types";

import { inputClass } from "./ui";

export function JobStatusControl({ jobId, status }: { jobId: string; status: JobStatus }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex items-center gap-2">
      <label htmlFor="job-status" className="text-sm text-muted">
        Status
      </label>
      <select
        id="job-status"
        key={status}
        defaultValue={status}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value as JobStatus;
          const select = e.target;
          setError(null);
          startTransition(async () => {
            const result = await setJobStatus(jobId, next);
            if (!result.ok) {
              setError(result.error);
              select.value = status;
            }
          });
        }}
        className={`${inputClass} w-auto! py-1.5`}
      >
        {Object.entries(JOB_STATUS_LABELS).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
