export const isMockMode = import.meta.env.VITE_API_MODE === 'mock'

export const features = {
  members: isMockMode,
  profileV3: isMockMode,
  quota: isMockMode,
  quotaGrants: isMockMode,
  apkCompare: isMockMode,
  verification: isMockMode,
  dualApproval: isMockMode,
  releaseFreeze: isMockMode,
  runnerList: isMockMode,
} as const
