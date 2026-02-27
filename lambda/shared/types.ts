// lambda/shared/types.ts

export interface FeatureFlag {
  id: string;
  enabled: boolean;
  description: string;
  createdAt: string;  // ISO 8601
  updatedAt: string;  // ISO 8601
  deleted: boolean;
}

export interface CreateFlagBody {
  id?: string;
  enabled?: boolean;
  description: string;
}

export interface UpdateFlagBody {
  enabled?: boolean;
  description?: string;
}
