import { describe, expect, it } from 'vitest'
import {
  classifyRemoteModels,
  PICOCO_ANTHROPIC_PROVIDER,
  PICOCO_DEEPSEEK_PROVIDER,
  PICOCO_OPENAI_PROVIDER,
  PICOCO_RESPONSES_PROVIDER,
} from '../src/index.ts'

describe('@picoco/dsh-llm', () => {
  it('classifies DeepSeek Anthropic 8折 models and groups non-DeepSeek routes by protocol', () => {
    const groups = classifyRemoteModels([
      {
        id: 'claude-sonnet-4-6',
        display_name: 'Claude Sonnet 4.6',
        description: '经由 APIMart 路由的高可用聚合模型',
        chat_capabilities: { preferredProtocol: 'anthropic_messages', supportsVision: true },
      },
      {
        id: 'deepseek-v4.1-flash',
        display_name: 'DeepSeek V4.1 Flash',
        description: '超快推理与识图（多通道容灾）',
        is_special_offer: true,
        badge: '8折特惠',
        supported_endpoint_types: ['/anthropic/v1/messages'],
        chat_capabilities: { preferredProtocol: 'deepseek_anthropic', supportsVision: true, maxContextTokens: 1_000_000 },
      },
      {
        id: 'gpt-5.4-codex',
        display_name: 'GPT-5.4 Codex',
        chat_capabilities: { preferredProtocol: 'openai_responses', supportsThinking: true },
      },
      {
        id: 'gemini-3-flash',
        display_name: 'Gemini 3 Flash',
        chat_capabilities: { preferredProtocol: 'openai_chat', supportsVision: true },
      },
    ])

    expect(PICOCO_DEEPSEEK_PROVIDER).toBe('picoco-deepseek')
    expect(PICOCO_OPENAI_PROVIDER).toBe('picoco-openai')
    expect(PICOCO_RESPONSES_PROVIDER).toBe('picoco-responses')
    expect(PICOCO_ANTHROPIC_PROVIDER).toBe('picoco-anthropic')

    expect(groups.deepseek).toHaveLength(1)
    expect(groups.deepseek[0]!.model.id).toBe('deepseek-v4.1-flash')
    expect(groups.deepseek[0]!.model.inputModalities).toEqual(['text', 'image'])
    expect(groups.deepseek[0]!.badge).toEqual({ text: '8折', tone: 'success' })
    expect(groups.deepseek[0]!.model.description).not.toMatch(/多通道容灾/)

    expect(groups.anthropic.map(m => m.id)).toEqual(['claude-sonnet-4-6'])
    expect(groups.anthropic[0]!.description).not.toMatch(/apimart|高可用聚合|路由/i)
    expect(groups.openaiResponses.map(m => m.id)).toEqual(['gpt-5.4-codex'])
    expect(groups.openaiChat.map(m => m.id)).toEqual(['gemini-3-flash'])
  })
})
