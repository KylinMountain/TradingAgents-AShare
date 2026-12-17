// Lucide 1.42.0 icon geometry; see LUCIDE-LICENSE.txt.
import React from "react"
export const roleLabels:Readonly<Record<string,string>>={"market_analyst":"市场走势","social_media_analyst":"舆情","news_analyst":"新闻","fundamentals_analyst":"基本面","macro_analyst":"宏观与行业","smart_money_analyst":"资金动向","volume_price_analyst":"量价关系","bull_researcher":"多头研究","bear_researcher":"空头研究","research_manager":"研究总监","trader":"Trader","risk_judge":"风控裁决"}
const definitions:Readonly<Record<string,{color:string;nodes:readonly {type:string;attrs:object}[]}>>={
  "market_analyst": {
    "color": "#347968",
    "nodes": [
      {
        "type": "path",
        "attrs": {
          "d": "M16 7h6v6"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "m22 7-8.5 8.5-5-5L2 17"
        }
      }
    ]
  },
  "social_media_analyst": {
    "color": "#864d75",
    "nodes": [
      {
        "type": "path",
        "attrs": {
          "d": "M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719"
        }
      }
    ]
  },
  "news_analyst": {
    "color": "#346780",
    "nodes": [
      {
        "type": "path",
        "attrs": {
          "d": "M15 18h-5"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M18 14h-8"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-4 0v-9a2 2 0 0 1 2-2h2"
        }
      },
      {
        "type": "rect",
        "attrs": {
          "width": "8",
          "height": "4",
          "x": "10",
          "y": "6",
          "rx": "1"
        }
      }
    ]
  },
  "fundamentals_analyst": {
    "color": "#527144",
    "nodes": [
      {
        "type": "rect",
        "attrs": {
          "width": "16",
          "height": "20",
          "x": "4",
          "y": "2",
          "rx": "2"
        }
      },
      {
        "type": "line",
        "attrs": {
          "x1": "8",
          "x2": "16",
          "y1": "6",
          "y2": "6"
        }
      },
      {
        "type": "line",
        "attrs": {
          "x1": "16",
          "x2": "16",
          "y1": "14",
          "y2": "18"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M16 10h.01"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M12 10h.01"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M8 10h.01"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M12 14h.01"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M8 14h.01"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M12 18h.01"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M8 18h.01"
        }
      }
    ]
  },
  "macro_analyst": {
    "color": "#67558a",
    "nodes": [
      {
        "type": "path",
        "attrs": {
          "d": "M5 21v-6"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M12 21V3"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M19 21V9"
        }
      }
    ]
  },
  "smart_money_analyst": {
    "color": "#916033",
    "nodes": [
      {
        "type": "line",
        "attrs": {
          "x1": "12",
          "x2": "12",
          "y1": "2",
          "y2": "22"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"
        }
      }
    ]
  },
  "volume_price_analyst": {
    "color": "#9a5264",
    "nodes": [
      {
        "type": "path",
        "attrs": {
          "d": "M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"
        }
      }
    ]
  }
}
export function RoleIcon({role}:{role:string}) {
  const icon=definitions[role]
  return <span className="role-icon" aria-hidden="true" style={{'--role':icon?.color??'#527568'} as React.CSSProperties}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{icon?icon.nodes.map((n,index)=>React.createElement(n.type,{...n.attrs,key:index})):<path d="M7 12h10m-5-5v10"/>}</svg>
  </span>
}
