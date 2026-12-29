import { useEffect, useState, useCallback, useRef } from 'react'
import { getWebSocketUrl } from '../lib/api'

const RECONNECT_DELAY = 3000
const MAX_RECONNECT_ATTEMPTS = 10

export function useWebSocket() {
  const [isConnected, setIsConnected] = useState(false)
  const [lastMessage, setLastMessage] = useState(null)
  const [connectionStatus, setConnectionStatus] = useState('connecting')
  const wsRef = useRef(null)
  const reconnectAttempts = useRef(0)
  const reconnectTimeout = useRef(null)
  const connectRef = useRef(null)
  const closedByUser = useRef(false)

  const connect = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) return

    try {
      const ws = new WebSocket(getWebSocketUrl())
      wsRef.current = ws

      ws.onopen = () => {
        setIsConnected(true)
        setConnectionStatus('connected')
        reconnectAttempts.current = 0
      }

      ws.onclose = () => {
        setIsConnected(false)
        if (closedByUser.current) return
        setConnectionStatus('reconnecting')

        if (reconnectAttempts.current < MAX_RECONNECT_ATTEMPTS) {
          const delay = RECONNECT_DELAY * Math.pow(1.5, reconnectAttempts.current)
          reconnectAttempts.current++
          reconnectTimeout.current = setTimeout(() => connectRef.current?.(), delay)
        } else {
          setConnectionStatus('failed')
        }
      }

      ws.onerror = () => {
        // The close handler drives reconnect state.
      }

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data)
          setLastMessage(data)
        } catch (err) {
          console.error('Failed to parse WebSocket message:', err)
        }
      }
    } catch (err) {
      console.error('Failed to create WebSocket:', err)
      setConnectionStatus('failed')
    }
  }, [])

  useEffect(() => {
    connectRef.current = connect
  }, [connect])

  useEffect(() => {
    closedByUser.current = false
    connect()

    return () => {
      closedByUser.current = true
      if (reconnectTimeout.current) {
        clearTimeout(reconnectTimeout.current)
      }
      if (wsRef.current) {
        wsRef.current.close()
      }
    }
  }, [connect])

  const reconnect = useCallback(() => {
    reconnectAttempts.current = 0
    closedByUser.current = false
    if (wsRef.current) {
      wsRef.current.close()
    }
    connect()
  }, [connect])

  return {
    isConnected,
    lastMessage,
    connectionStatus,
    reconnect,
  }
}

export default useWebSocket
