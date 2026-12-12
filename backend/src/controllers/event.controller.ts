import { Request, Response } from 'express';
import { EventService } from '../services/event.service';
import { createEventSchema } from '../validation/event.validation';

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
}
