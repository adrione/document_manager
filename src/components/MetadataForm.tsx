'use client';

import React from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Save, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { MetadataSchema, type Metadata } from '@/lib/schemas';

// Create Select component since we need it
const Select = ({ 
  value, 
  onValueChange, 
  children, 
  placeholder,
  disabled 
}: {
  value?: string;
  onValueChange: (value: string) => void;
  children: React.ReactNode;
  placeholder?: string;
  disabled?: boolean;
}) => (
  <select
    value={value}
    onChange={(e) => onValueChange(e.target.value)}
    disabled={disabled}
    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
  >
    {placeholder && <option value="">{placeholder}</option>}
    {children}
  </select>
);

const SelectOption = ({ value, children }: { value: string; children: React.ReactNode }) => (
  <option value={value}>{children}</option>
);

// Tag input component for custom values
const TagInput = ({
  value = [],
  onValueChange,
  placeholder,
  disabled,
  maxTags
}: {
  value?: string[];
  onValueChange: (value: string[]) => void;
  placeholder?: string;
  disabled?: boolean;
  maxTags?: number;
}) => {
  const [inputValue, setInputValue] = React.useState('');

  const addTag = (tagValue: string) => {
    const trimmed = tagValue.trim();
    if (trimmed && !value.includes(trimmed) && (!maxTags || value.length < maxTags)) {
      onValueChange([...value, trimmed]);
      setInputValue('');
    }
  };

  const removeTag = (tagToRemove: string) => {
    onValueChange(value.filter(tag => tag !== tagToRemove));
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addTag(inputValue);
    } else if (e.key === 'Backspace' && inputValue === '' && value.length > 0) {
      removeTag(value[value.length - 1]);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2 min-h-[2.5rem] p-2 border border-input rounded-md">
        {value.map(tag => (
          <span
            key={tag}
            className="inline-flex items-center gap-1 px-2 py-1 bg-secondary text-secondary-foreground rounded-sm text-xs"
          >
            {tag}
            <button
              type="button"
              onClick={() => removeTag(tag)}
              className="hover:bg-secondary-foreground/20 rounded-full p-0.5"
              disabled={disabled}
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        <input
          type="text"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={() => inputValue.trim() && addTag(inputValue)}
          placeholder={value.length === 0 ? placeholder : ''}
          disabled={disabled || Boolean(maxTags && value.length >= maxTags)}
          className="flex-1 min-w-[120px] bg-transparent outline-none text-sm"
        />
      </div>
      {maxTags && (
        <p className="text-xs text-muted-foreground">
          {value.length}/{maxTags} tags
        </p>
      )}
    </div>
  );
};

// Multi-select component
const MultiSelect = ({
  value = [],
  onValueChange,
  options,
  placeholder,
  disabled
}: {
  value?: string[];
  onValueChange: (value: string[]) => void;
  options: { value: string; label: string }[];
  placeholder?: string;
  disabled?: boolean;
}) => {
  const handleChange = (optionValue: string) => {
    if (value.includes(optionValue)) {
      onValueChange(value.filter(v => v !== optionValue));
    } else {
      onValueChange([...value, optionValue]);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2 min-h-[2.5rem] p-2 border border-input rounded-md">
        {value.length === 0 && (
          <span className="text-muted-foreground text-sm">{placeholder}</span>
        )}
        {value.map(val => {
          const option = options.find(opt => opt.value === val);
          return (
            <span
              key={val}
              className="inline-flex items-center gap-1 px-2 py-1 bg-secondary text-secondary-foreground rounded-sm text-xs"
            >
              {option?.label || val}
              <button
                type="button"
                onClick={() => handleChange(val)}
                className="hover:bg-secondary-foreground/20 rounded-full p-0.5"
                disabled={disabled}
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-1">
        {options.map(option => (
          <button
            key={option.value}
            type="button"
            onClick={() => handleChange(option.value)}
            disabled={disabled}
            className={cn(
              "px-2 py-1 text-xs rounded-sm border border-input hover:bg-accent hover:text-accent-foreground",
              value.includes(option.value) && "bg-primary text-primary-foreground"
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
};

interface MetadataFormProps {
  metadata: Partial<Metadata>;
  onSave: (metadata: Metadata) => void;
  onCancel: () => void;
  isLoading?: boolean;
  className?: string;
}

export function MetadataForm({ 
  metadata, 
  onSave, 
  onCancel, 
  isLoading = false,
  className 
}: MetadataFormProps) {
  
  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isValid },
    watch
  } = useForm<Metadata>({
    resolver: zodResolver(MetadataSchema),
    defaultValues: {
      material_types: metadata.material_types || [],
      material_types_custom: metadata.material_types_custom || [],
      document_type: metadata.document_type || 'other',
      title: metadata.title || '',
      year: metadata.year || new Date().getFullYear(),
      relevant_segments: metadata.relevant_segments || [],
      relevant_segments_custom: metadata.relevant_segments_custom || [],
      topics: metadata.topics || [],
      topics_custom: metadata.topics_custom || [],
      is_core_reference: metadata.is_core_reference || false
    }
  });

  const materialTypeOptions = [
    { value: 'Creatine', label: 'Creatine' },
    { value: 'HMB', label: 'HMB' },
    { value: 'Beta-Alanine', label: 'Beta-Alanine' },
    { value: 'Other', label: 'Other' }
  ];

  const documentTypeOptions = [
    { value: 'study', label: 'Study' },
    { value: 'overview', label: 'Overview' },
    { value: 'guideline', label: 'Guideline' },
    { value: 'news', label: 'News' },
    { value: 'other', label: 'Other' }
  ];

  const segmentOptions = [
    { value: 'seniors_55', label: 'Seniors 55+' },
    { value: 'women_30_55', label: 'Women 30-55' },
    { value: 'knowledge_workers', label: 'Knowledge Workers' },
    { value: 'athletes', label: 'Athletes' },
    { value: 'post_menopause', label: 'Post Menopause' }
  ];

  const topicOptions = [
    { value: 'cognitive', label: 'Cognitive' },
    { value: 'muscle', label: 'Muscle' },
    { value: 'bone_health', label: 'Bone Health' },
    { value: 'fatigue', label: 'Fatigue' },
    { value: 'metabolism', label: 'Metabolism' },
    { value: 'safety', label: 'Safety' }
  ];

  const materialType = watch('material_types');

  const onSubmit = (data: Metadata) => {
    onSave(data);
  };

  return (
    <Card className={cn("w-full", className)}>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
        <CardTitle className="text-lg font-semibold">Edit Metadata</CardTitle>
        <div className="flex gap-2">
          <Button 
            type="button"
            variant="outline" 
            size="sm"
            onClick={onCancel}
            disabled={isLoading}
          >
            <X className="h-4 w-4 mr-1" />
            Cancel
          </Button>
          <Button 
            type="submit"
            form="metadata-form"
            size="sm"
            disabled={!isValid || isLoading}
          >
            <Save className="h-4 w-4 mr-1" />
            {isLoading ? 'Saving...' : 'Save'}
          </Button>
        </div>
      </CardHeader>
      
      <CardContent>
        <form 
          id="metadata-form"
          onSubmit={handleSubmit(onSubmit)} 
          className="space-y-6"
        >
          {/* Title */}
          <div className="space-y-2">
            <Label htmlFor="title">Title</Label>
            <Input
              id="title"
              {...register('title')}
              placeholder="Enter document title"
              disabled={isLoading}
            />
            {errors.title && (
              <p className="text-sm text-destructive">{errors.title.message}</p>
            )}
          </div>

          {/* Year */}
          <div className="space-y-2">
            <Label htmlFor="year">Year</Label>
            <Input
              id="year"
              type="number"
              min="1900"
              max="2100"
              {...register('year', { valueAsNumber: true })}
              disabled={isLoading}
            />
            {errors.year && (
              <p className="text-sm text-destructive">{errors.year.message}</p>
            )}
          </div>

          {/* Material Type */}
          <div className="space-y-2">
            <Label>Material Type</Label>
            <Controller
              name="material_types"
              control={control}
              render={({ field }) => (
                <Select
                  value={field.value}
                  onValueChange={field.onChange}
                  disabled={isLoading}
                >
                  {materialTypeOptions.map(option => (
                    <SelectOption key={option.value} value={option.value}>
                      {option.label}
                    </SelectOption>
                  ))}
                </Select>
              )}
            />
            {errors.material_types && (
              <p className="text-sm text-destructive">{errors.material_types.message}</p>
            )}
          </div>

          {/* Custom Material Type - only show when "Other" is selected */}
          {materialType === 'Other' && (
            <div className="space-y-2">
              <Label htmlFor="material_types_custom">Custom Material Type</Label>
              <Input
                id="material_types_custom"
                {...register('material_types_custom')}
                placeholder="e.g., Whey Protein, Magnesium, etc."
                disabled={isLoading}
              />
              {errors.material_types_custom && (
                <p className="text-sm text-destructive">{errors.material_types_custom.message}</p>
              )}
            </div>
          )}

          {/* Document Type */}
          <div className="space-y-2">
            <Label>Document Type</Label>
            <Controller
              name="document_type"
              control={control}
              render={({ field }) => (
                <Select
                  value={field.value}
                  onValueChange={field.onChange}
                  disabled={isLoading}
                >
                  {documentTypeOptions.map(option => (
                    <SelectOption key={option.value} value={option.value}>
                      {option.label}
                    </SelectOption>
                  ))}
                </Select>
              )}
            />
            {errors.document_type && (
              <p className="text-sm text-destructive">{errors.document_type.message}</p>
            )}
          </div>

          {/* Relevant Segments */}
          <div className="space-y-2">
            <Label>Relevant Segments</Label>
            <Controller
              name="relevant_segments"
              control={control}
              render={({ field }) => (
                <MultiSelect
                  value={field.value}
                  onValueChange={field.onChange}
                  options={segmentOptions}
                  placeholder="Select relevant segments"
                  disabled={isLoading}
                />
              )}
            />
            {errors.relevant_segments && (
              <p className="text-sm text-destructive">{errors.relevant_segments.message}</p>
            )}
          </div>

          {/* Custom Relevant Segments */}
          <div className="space-y-2">
            <Label>Additional Segments</Label>
            <Controller
              name="relevant_segments_custom"
              control={control}
              render={({ field }) => (
                <TagInput
                  value={field.value || []}
                  onValueChange={field.onChange}
                  placeholder="Add custom population segments (e.g., Teenagers, Seniors 65+)"
                  disabled={isLoading}
                  maxTags={10}
                />
              )}
            />
            {errors.relevant_segments_custom && (
              <p className="text-sm text-destructive">{errors.relevant_segments_custom.message}</p>
            )}
          </div>

          {/* Topics */}
          <div className="space-y-2">
            <Label>Topics</Label>
            <Controller
              name="topics"
              control={control}
              render={({ field }) => (
                <MultiSelect
                  value={field.value}
                  onValueChange={field.onChange}
                  options={topicOptions}
                  placeholder="Select relevant topics"
                  disabled={isLoading}
                />
              )}
            />
            {errors.topics && (
              <p className="text-sm text-destructive">{errors.topics.message}</p>
            )}
          </div>

          {/* Custom Topics */}
          <div className="space-y-2">
            <Label>Additional Topics</Label>
            <Controller
              name="topics_custom"
              control={control}
              render={({ field }) => (
                <TagInput
                  value={field.value || []}
                  onValueChange={field.onChange}
                  placeholder="Add custom health topics (e.g., Sleep Quality, Heart Health, Recovery)"
                  disabled={isLoading}
                  maxTags={20}
                />
              )}
            />
            {errors.topics_custom && (
              <p className="text-sm text-destructive">{errors.topics_custom.message}</p>
            )}
          </div>

          {/* Core Reference */}
          <div className="space-y-2">
            <div className="flex items-center space-x-2">
              <input
                id="is_core_reference"
                type="checkbox"
                {...register('is_core_reference')}
                disabled={isLoading}
                className="h-4 w-4 rounded border border-input"
              />
              <Label htmlFor="is_core_reference">
                Mark as core reference document
              </Label>
            </div>
            {errors.is_core_reference && (
              <p className="text-sm text-destructive">{errors.is_core_reference.message}</p>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}