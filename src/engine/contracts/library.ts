import type {
  BookId,
  CategoryId,
  ContractVersion,
  LocalizedText,
  QualityTier,
  SceneError,
  WorldTransform,
} from './common'

export interface CategorySummary {
  categoryId: CategoryId
  title: LocalizedText
  order: number
  coverUrl?: string
  theme?: Record<string, string>
}

export interface BookSummary {
  bookId: BookId
  categoryId: CategoryId
  title: LocalizedText
  coverUrl?: string
  pageCount: number
  ageRange?: string
}

export interface LibrarySceneProps {
  contractVersion: ContractVersion
  categories: CategorySummary[]
  books: BookSummary[]
  focusedCategoryId?: CategoryId | null
  quality: QualityTier
  reducedMotion: boolean
  /** false 时暂停动画与射线，但保留场景资源。 */
  active: boolean
  onReady?: () => void
  onCategoryFocus?: (event: {
    categoryId: CategoryId
    source: 'pointer' | 'keyboard' | 'programmatic'
  }) => void
  onBookActivate?: (event: {
    bookId: BookId
    categoryId: CategoryId
    /** 书本在图书馆世界坐标中的位置，用于 BookEngine 的飞行入场。 */
    origin: WorldTransform
  }) => void
  onError?: (error: SceneError) => void
}

export interface LibrarySceneHandle {
  focusCategory(
    categoryId: CategoryId,
    options?: { animate?: boolean; durationMs?: number },
  ): Promise<void>
  resetView(options?: { animate?: boolean }): Promise<void>
  getBookAnchor(bookId: BookId): WorldTransform | null
}
