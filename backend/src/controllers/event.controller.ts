import { Request, Response } from 'express';
import { EventService } from '../services/event.service';
import {
  createEventSchema,
  listEventsQuerySchema,
  searchEventsQuerySchema,
  uuidParamSchema,
} from '../validation/event.validation';

/**
 * HTTP controller for `/api/events/*` endpoints.
 */
export class EventController {
  constructor(private readonly eventService: EventService) {}

  create = async (req: Request, res: Response): Promise<void> => {
    const parsed = createEventSchema.parse(req.body);
    const event = await this.eventService.createEvent(parsed);
    res.status(201).json({ event });
  };

  list = async (req: Request, res: Response): Promise<void> => {
    const parsed = listEventsQuerySchema.parse(req.query);
    const includePast = req.user?.role === 'ADMIN' ? parsed.includePast : false;
    const result = await this.eventService.listEvents({
      page: parsed.page,
      pageSize: parsed.pageSize,
      includePast,
    });
    res.status(200).json(result);
  };

  search = async (req: Request, res: Response): Promise<void> => {
    const parsed = searchEventsQuerySchema.parse(req.query);
    const result = await this.eventService.searchEvents(parsed);
    res.status(200).json(result);
  };

  getById = async (req: Request, res: Response): Promise<void> => {
    const { id } = uuidParamSchema.parse(req.params);
    const event = await this.eventService.getEventById(id);
    res.status(200).json({ event });
  };
}
