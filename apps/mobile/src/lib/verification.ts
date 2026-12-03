import { Platform } from 'react-native';
import type { ImagePickerAsset } from 'expo-image-picker';

import { api } from './api';
import type { VerificationDocument } from '@/types/api';

export const VERIFICATION_KIND_LABELS: Record<string, string> = {
  ghana_card_front: 'Ghana Card (front)',
  ghana_card_back: 'Ghana Card (back)',
  selfie: 'Selfie holding Ghana Card',
  driver_licence: "Driver's licence",
  vehicle_registration: 'Vehicle registration',
  insurance: 'Vehicle insurance',
  business_registration: 'Business registration',
  category_licence: 'Category licence',
  premises_photo: 'Premises photo',
};

export function verificationKindLabel(kind: string): string {
  return VERIFICATION_KIND_LABELS[kind] ?? kind.replace(/_/g, ' ');
}

export const VERIFICATION_STATUS_LABEL: Record<string, string> = {
  pending: 'In review',
  approved: 'Approved',
  rejected: 'Rejected',
};

export async function uploadVerificationDocument(kind: string, asset: ImagePickerAsset) {
  const form = new FormData();
  form.append('kind', kind);
  const name = asset.fileName ?? `${kind}.jpg`;
  if (Platform.OS === 'web') {
    const response = await fetch(asset.uri);
    const blob = await response.blob();
    form.append('upload', blob, name);
  } else {
    form.append(
      'upload',
      {
        uri: asset.uri,
        name,
        type: asset.mimeType ?? 'image/jpeg',
      } as unknown as Blob,
    );
  }
  const { data } = await api.post<VerificationDocument>('/verification/documents', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data;
}
