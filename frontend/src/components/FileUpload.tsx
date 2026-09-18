import { useState, useCallback, useRef, DragEvent, ChangeEvent } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Upload, X, CheckCircle, AlertCircle, File, Image, FileText, Loader2, Trash2 } from 'lucide-react'

export interface UploadedFile {
  id: string
  file: File
  preview?: string
  progress: number
  status: 'pending' | 'uploading' | 'completed' | 'error'
  error?: string
}

interface FileUploadProps {
  accept?: string
  maxFiles?: number
  maxSize?: number
  multiple?: boolean
  onUpload?: (files: UploadedFile[]) => Promise<void>
  onRemove?: (file: UploadedFile) => void
  value?: UploadedFile[]
  onChange?: (files: UploadedFile[]) => void
  disabled?: boolean
  className?: string
  showPreviews?: boolean
  compact?: boolean
}

export function FileUpload({
  accept = '*/*',
  maxFiles = 10,
  maxSize = 10 * 1024 * 1024,
  multiple = true,
  onUpload,
  onRemove,
  value = [],
  disabled = false,
  className = '',
  showPreviews = true,
  compact = false,
}: FileUploadProps) {
  const [files, setFiles] = useState<UploadedFile[]>(value)
  const [isDragging, setIsDragging] = useState(false)
  const [uploading, setUploading] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const dropzoneRef = useRef<HTMLDivElement>(null)

  const validateFile = (file: File): string | null => {
    if (file.size > maxSize) {
      return `Datei "${file.name}" ist zu groß (Max: ${formatFileSize(maxSize)})`
    }
    return null
  }

  const addFiles = useCallback(
    (newFiles: FileList | File[]) => {
      const fileArray = Array.from(newFiles)
      const validFiles: UploadedFile[] = []

      for (const file of fileArray) {
        if (files.length + validFiles.length >= maxFiles) break

        const error = validateFile(file)
        if (error) {
          // Could add to error state
          continue
        }

        const uploadedFile: UploadedFile = {
          id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
          file,
          progress: 0,
          status: 'pending',
        }

        if (showPreviews && file.type.startsWith('image/')) {
          const reader = new FileReader()
          reader.onload = (e) => {
            setFiles((prev) =>
              prev.map((f) => (f.id === uploadedFile.id ? { ...f, preview: e.target?.result as string } : f)),
            )
          }
          reader.readAsDataURL(file)
        }

        validFiles.push(uploadedFile)
      }

      if (validFiles.length > 0) {
        setFiles((prev) => [...prev, ...validFiles])
      }
    },
    [files.length, maxFiles, maxSize, showPreviews],
  )

  const removeFile = useCallback(
    (id: string) => {
      const file = files.find((f) => f.id === id)
      setFiles((prev) => prev.filter((f) => f.id !== id))
      onRemove?.(file!)
    },
    [files, onRemove],
  )

  const handleDrop = useCallback(
    (e: DragEvent) => {
      e.preventDefault()
      e.stopPropagation()
      setIsDragging(false)

      if (disabled) return
      if (e.dataTransfer.files.length > 0) {
        addFiles(e.dataTransfer.files)
      }
    },
    [addFiles, disabled],
  )

  const handleDragOver = useCallback(
    (e: DragEvent) => {
      e.preventDefault()
      e.stopPropagation()
      if (!disabled) setIsDragging(true)
    },
    [disabled],
  )

  const handleDragLeave = useCallback((e: DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)
  }, [])

  const handleInputChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      if (e.target.files && e.target.files.length > 0) {
        addFiles(e.target.files)
      }
      e.target.value = ''
    },
    [addFiles],
  )

  const handleUpload = useCallback(async () => {
    if (!onUpload || uploading) return
    const pendingFiles = files.filter((f) => f.status === 'pending' || f.status === 'error')
    if (pendingFiles.length === 0) return

    setUploading(true)
    for (const file of pendingFiles) {
      setFiles((prev) => prev.map((f) => (f.id === file.id ? { ...f, status: 'uploading', progress: 0 } : f)))
    }

    try {
      await onUpload(pendingFiles)
      setFiles((prev) =>
        prev.map((f) =>
          pendingFiles.some((p) => p.id === f.id) ? { ...f, status: 'completed', progress: 100 } : f,
        ),
      )
    } catch (error) {
      setFiles((prev) =>
        prev.map((f) =>
          pendingFiles.some((p) => p.id === f.id)
            ? {
                ...f,
                status: 'error',
                error: error instanceof Error ? error.message : 'Upload fehlgeschlagen',
              }
            : f,
        ),
      )
    } finally {
      setUploading(false)
    }
  }, [files, onUpload, uploading])

  const getFileIcon = (file: File) => {
    if (file.type.startsWith('image/')) return <Image size={20} />
    if (file.type.startsWith('text/') || file.type === 'application/pdf') return <FileText size={20} />
    return <File size={20} />
  }

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return '0 Bytes'
    const k = 1024
    const sizes = ['Bytes', 'KB', 'MB', 'GB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
  }

  if (compact) {
    return (
      <div className={`file-upload-compact ${className}`}>
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          multiple={multiple}
          onChange={handleInputChange}
          disabled={disabled}
          style={{ display: 'none' }}
        />
        <div
          ref={dropzoneRef}
          className={`dropzone ${isDragging ? 'dragging' : ''}`}
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onClick={() => !disabled && inputRef.current?.click()}
        >
          <Upload size={24} />
          <span>Dateien hierher ziehen oder klicken</span>
          {files.length > 0 && (
            <span className="file-count">
              {files.length} Datei{files.length !== 1 ? 'en' : ''}
            </span>
          )}
        </div>
        {files.length > 0 && (
          <div className="file-list">
            {files.map((file) => (
              <div key={file.id} className="file-item">
                {getFileIcon(file.file)}
                <span>{file.file.name}</span>
                <span>{formatFileSize(file.file.size)}</span>
                <button onClick={() => removeFile(file.id)} aria-label="Entfernen">
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className={`file-upload ${className}`}>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        onChange={handleInputChange}
        disabled={disabled}
        style={{ display: 'none' }}
      />

      <div
        ref={dropzoneRef}
        className={`dropzone ${isDragging ? 'dragging' : ''} ${files.length > 0 ? 'has-files' : ''}`}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onClick={() => !disabled && inputRef.current?.click()}
      >
        <motion.div
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="dropzone-content"
        >
          <Upload size={48} />
          <h3>Dateien hochladen</h3>
          <p>Ziehen Sie Dateien hierher oder klicken Sie zum Auswählen</p>
          <span className="hint">
            {multiple ? `Maximal ${maxFiles} Dateien, ` : ''}max. ${formatFileSize(maxSize)} pro Datei
          </span>
        </motion.div>
      </div>

      {files.length > 0 && (
        <AnimatePresence>
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="file-list"
          >
            {files.map((file) => (
              <motion.div
                key={file.id}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
                className={`file-item ${file.status}`}
              >
                <div className="file-preview">
                  {file.preview ? (
                    <img src={file.preview} alt={file.file.name} />
                  ) : (
                    <div className="file-icon">{getFileIcon(file.file)}</div>
                  )}
                </div>

                <div className="file-info">
                  <div className="file-name" title={file.file.name}>
                    {file.file.name}
                  </div>
                  <div className="file-meta">
                    <span>{formatFileSize(file.file.size)}</span>
                    {file.status === 'uploading' && (
                      <>
                        <span>•</span>
                        <motion.span
                          animate={{ opacity: [0.5, 1, 0.5] }}
                          transition={{ duration: 1, repeat: Infinity }}
                        >
                          Hochladen…
                        </motion.span>
                      </>
                    )}
                    {file.status === 'error' && (
                      <>
                        <span>•</span>
                        <AlertCircle size={12} />
                        <span className="error-text">{file.error}</span>
                      </>
                    )}
                    {file.status === 'completed' && (
                      <>
                        <span>•</span>
                        <CheckCircle size={12} className="success" />
                        <span className="success-text">Hochgeladen</span>
                      </>
                    )}
                  </div>

                  {file.status === 'uploading' && (
                    <div className="progress-bar">
                      <motion.div
                        className="progress-fill"
                        initial={{ width: 0 }}
                        animate={{ width: `${file.progress}%` }}
                        transition={{ duration: 0.3 }}
                      />
                    </div>
                  )}
                </div>

                <div className="file-actions">
                  {file.status === 'error' && (
                    <button
                      className="retry-btn"
                      onClick={() => {
                        setFiles((prev) =>
                          prev.map((f) => (f.id === file.id ? { ...f, status: 'pending' } : f)),
                        )
                        handleUpload()
                      }}
                    >
                      Erneut versuchen
                    </button>
                  )}
                  <button
                    className="remove-btn"
                    onClick={() => removeFile(file.id)}
                    aria-label={`Datei ${file.file.name} entfernen`}
                    disabled={file.status === 'uploading'}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </motion.div>
            ))}
          </motion.div>
        </AnimatePresence>
      )}

      {(files.some((f) => f.status === 'pending' || f.status === 'error') || uploading) && (
        <div className="upload-actions">
          <button
            className="btn-primary"
            onClick={handleUpload}
            disabled={uploading || !files.some((f) => f.status === 'pending' || f.status === 'error')}
          >
            {uploading ? (
              <>
                <Loader2 size={16} className="spinning" />
                Hochladen…
              </>
            ) : (
              'Hochladen'
            )}
          </button>
          <button className="btn-secondary" onClick={() => setFiles([])} disabled={uploading}>
            Alle entfernen
          </button>
        </div>
      )}
    </div>
  )
}
