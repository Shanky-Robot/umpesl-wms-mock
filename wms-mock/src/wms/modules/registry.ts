// Screens re-implemented as data-driven React pages (replacing the v1.2 content render). Grows per increment.
import type { ComponentType } from 'react'
import type { Screen } from '../spec/registry'
export const REACT_SCREENS: Record<string, ComponentType<{ screen: Screen }>> = {}
